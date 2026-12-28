import React, { useState, useEffect } from "react";
import { 
  FolderPlus, 
  UserCheck, 
  Stethoscope, 
  Award, 
  Calendar, 
  ShieldCheck, 
  CheckCircle2, 
  AlertCircle, 
  FileText, 
  Clock, 
  ExternalLink,
  ChevronRight,
  Edit3,
  Archive,
  RefreshCw
} from "lucide-react";
import { 
  MusicotherapyCase, 
  MusicotherapyIndication, 
  MusicotherapistQualification 
} from "../../types/musicotherapy";
import { musicotherapyService } from "../../services/musicotherapyService";
import { notifyNotSaved } from "../../utils/saveNotice";
import { useCurrentUser } from "../../contexts/AuthContext";
import { localDate } from "../../data/musicTherapyData";
import { isAdult } from "../../lib/age";
import { consentService, type AuthorizedPerson } from "../../services/consentService";
import { GuardianAuthorization } from "./GuardianAuthorization";

const ORIGIN_LABELS: Record<MusicotherapyIndication["origin"], string> = {
  neuropediatria: "Neuropediatria",
  psiquiatria: "Psiquiatria da Infância e Adolescência",
  pediatria: "Pediatria Geral",
  clinica_geral: "Clínica Geral",
  escola_aee: "Equipe Escolar / AEE",
  equipe_multidisciplinar: "Equipe Multidisciplinar (Fono/TO/Psi)",
  demanda_espontanea: "Demanda Espontânea da Família",
  outro: "Outro",
};

interface MusicTherapyCaseManagementProps {
  cases: MusicotherapyCase[];
  currentCase: MusicotherapyCase | null;
  onSelectCase: (c: MusicotherapyCase) => void;
  onCaseOpened: (c: MusicotherapyCase) => void;
  isDark?: boolean;
}

export const MusicTherapyCaseManagement: React.FC<MusicTherapyCaseManagementProps> = ({
  cases,
  currentCase,
  onSelectCase,
  onCaseOpened,
  isDark = true,
}) => {
  const { user, userProfile } = useCurrentUser();
  // Fora do perfil profissional, este campo do cadastro guarda a CIPTEA.
  const ownRegister = (userProfile.professionalRoleType && userProfile.professionalRegisterNumber) || "";
  const [saving, setSaving] = useState(false);
  const [showNewCaseModal, setShowNewCaseModal] = useState(false);
  const [showIndicationModal, setShowIndicationModal] = useState(false);
  const [showQualificationModal, setShowQualificationModal] = useState(false);

  // Form states - Case
  const [isMinor, setIsMinor] = useState(false);
  const [authorized, setAuthorized] = useState<AuthorizedPerson | null>(null);
  const [patientName, setPatientName] = useState("");
  const [patientBirthDate, setPatientBirthDate] = useState("");
  const [patientPronouns, setPatientPronouns] = useState("");
  const [patientCiptea, setPatientCiptea] = useState("");
  const [patientDiagnosis, setPatientDiagnosis] = useState("nao_informado");
  const [professionalName, setProfessionalName] = useState(userProfile.preferredName);
  const [professionalRegister, setProfessionalRegister] = useState(ownRegister);

  // Form states - Indication
  const [prescriberName, setPrescriberName] = useState("");
  const [prescriberRegister, setPrescriberRegister] = useState("");
  const [indicationOrigin, setIndicationOrigin] = useState<MusicotherapyIndication["origin"]>("neuropediatria");
  const [recommendedFrequency, setRecommendedFrequency] = useState("");
  const [mentionedGoals, setMentionedGoals] = useState("");
  const [indication, setIndication] = useState<MusicotherapyIndication | null>(null);

  // Form states - Qualification
  const [degree, setDegree] = useState("");
  const [institution, setInstitution] = useState("");
  const [registerInfo, setRegisterInfo] = useState(ownRegister);

  // Feedback
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const say = (message: string) => {
    setFeedbackMessage(message);
    setTimeout(() => setFeedbackMessage(null), 3000);
  };

  /** Grava e só fecha a janela quando o banco confirma. */
  const save = async (what: string, action: () => Promise<void>) => {
    setSaving(true);
    try {
      await action();
    } catch (e) {
      notifyNotSaved(what, e instanceof Error ? e.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const [indicationState, setIndicationState] = useState<"loading" | "ready" | "error">("loading");
  const caseId = currentCase?.id;
  useEffect(() => {
    let active = true;
    setIndicationState("loading");
    setIndication(null);
    if (!caseId) return;
    musicotherapyService.getIndication(caseId).then(
      (found) => {
        if (!active) return;
        setIndication(found);
        setPrescriberName(found?.prescriber_name ?? "");
        setPrescriberRegister(found?.prescriber_register ?? "");
        setIndicationOrigin(found?.origin ?? "neuropediatria");
        setRecommendedFrequency(found?.recommended_frequency ?? "");
        setMentionedGoals(found?.mentioned_goals ?? "");
        setIndicationState("ready");
      },
      () => active && setIndicationState("error")
    );
    return () => {
      active = false;
    };
  }, [caseId]);

  /** Lê antes de abrir: salvar por cima do que não foi lido apagaria a habilitação gravada. */
  const openQualification = async () => {
    if (!user) return;
    try {
      const found = await musicotherapyService.getQualification(user.id);
      if (found) {
        setDegree(found.degree);
        setInstitution(found.institution);
        setRegisterInfo(found.register_info);
      }
      setShowQualificationModal(true);
    } catch (e) {
      alert(`Não foi possível ler sua habilitação. ${e instanceof Error ? e.message : ""}`);
    }
  };

  const handleCreateCase = (e: React.FormEvent) => {
    e.preventDefault();
    if (isMinor ? !authorized : !patientName.trim()) return;
    // Nem o nome sai do aparelho: os dados de um menor entram pelas mãos do responsável.
    if (!isMinor && isAdult(patientBirthDate) === false) return setIsMinor(true);
    return save("Prontuário de musicoterapia", async () => {
      const details = {
        pronouns: patientPronouns.trim(),
        ciptea: patientCiptea.trim(),
        diagnosisStatus: patientDiagnosis,
        professionalName: professionalName.trim(),
        professionalRegister: professionalRegister.trim(),
        startDate: localDate(),
      };
      const opened = isMinor
        ? await consentService.openAuthorizedCase({ personId: authorized!.id, ...details })
        : await musicotherapyService.openCase({ patientName: patientName.trim(), birthDate: patientBirthDate, ...details });
      onCaseOpened(opened);
      setShowNewCaseModal(false);
      setIsMinor(false);
      setAuthorized(null);
      setPatientName("");
      setPatientBirthDate("");
      setPatientPronouns("");
      setPatientCiptea("");
      setPatientDiagnosis("nao_informado");
      say(`Prontuário de ${opened.patient_name} gravado no banco.`);
    });
  };

  const handleSaveIndication = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentCase) return;
    return save("Encaminhamento", async () => {
      setIndication(
        await musicotherapyService.saveIndication({
          id: indication?.id ?? crypto.randomUUID(),
          case_id: currentCase.id,
          patient_id: currentCase.patient_id,
          indication_date: indication?.indication_date ?? localDate(),
          prescriber_name: prescriberName.trim(),
          prescriber_specialty: ORIGIN_LABELS[indicationOrigin],
          prescriber_register: prescriberRegister.trim(),
          origin: indicationOrigin,
          recommended_frequency: recommendedFrequency.trim(),
          recommended_duration: indication?.recommended_duration ?? "",
          mentioned_goals: mentionedGoals.trim(),
          notes: indication?.notes ?? "",
          created_by: currentCase.professional_id,
        })
      );
      setShowIndicationModal(false);
      say("Encaminhamento gravado no banco.");
    });
  };

  const handleSaveQualification = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    return save("Habilitação profissional", async () => {
      await musicotherapyService.saveQualification({
        professional_id: user.id,
        professional_name: userProfile.preferredName,
        degree: degree.trim(),
        institution: institution.trim(),
        qualification_type: "graduacao",
        completion_date: "",
        register_info: registerInfo.trim(),
      });
      setShowQualificationModal(false);
      say("Habilitação gravada no banco.");
    });
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / Case Selection Card */}
      <div className={`p-6 rounded-2xl border shadow-md ${
        isDark ? "bg-slate-900 border-slate-800 text-slate-100" : "bg-white border-slate-200 text-slate-900"
      }`}>
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/20">
                Prontuário Ativo de Musicoterapia
              </span>
              <span className="text-xs text-slate-400">• Protocolo Clínico NC-MT1</span>
            </div>
            <h2 className="text-xl font-black mt-1 flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-teal-600 dark:text-teal-400" />
              {currentCase ? currentCase.patient_name : "Nenhum caso clínico selecionado"}
            </h2>
            <p className="text-xs text-slate-400">
              {currentCase?.patient_ciptea ? `CIPTEA: ${currentCase.patient_ciptea} | ` : ""}
              {currentCase?.patient_pronouns ? `Pronomes: ${currentCase.patient_pronouns} | ` : ""}
              Início do acompanhamento: {currentCase?.start_date || "Não definido"}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setShowNewCaseModal(true)}
              className="px-3.5 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
            >
              <FolderPlus className="w-4 h-4" /> Novo Prontuário
            </button>
            <button
              onClick={openQualification}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
              title="Registro e Habilitação Profissional do Musicoterapeuta (CBO 2263-05)"
            >
              <Award className="w-4 h-4 text-amber-400" /> Habilitação Profissional
            </button>
          </div>
        </div>

        {/* Selected Case Quick Overview Grid */}
        {currentCase && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 text-xs">
            <div className={`p-3 rounded-xl border ${isDark ? "bg-slate-950 border-slate-800" : "bg-slate-50 border-slate-200"}`}>
              <span className="text-slate-400 font-semibold block">Musicoterapeuta Responsável:</span>
              <span className="font-bold text-slate-200">{currentCase.professional_name}</span>
              <span className="text-[11px] text-teal-400 block mt-0.5">{currentCase.professional_register || "Registro não informado"}</span>
            </div>

            <div className={`p-3 rounded-xl border ${isDark ? "bg-slate-950 border-slate-800" : "bg-slate-50 border-slate-200"}`}>
              <span className="text-slate-400 font-semibold block">Status Clínico do Prontuário:</span>
              <div className="flex items-center gap-2 mt-1">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                <span className="font-bold uppercase tracking-wider text-emerald-400">
                  {currentCase.status === "active" ? "Acompanhamento Ativo" : currentCase.status}
                </span>
              </div>
              
            </div>

            <div className={`p-3 rounded-xl border ${isDark ? "bg-slate-950 border-slate-800" : "bg-slate-50 border-slate-200"}`}>
              <div className="flex items-center justify-between">
                <span className="text-slate-400 font-semibold">Encaminhamento / Prescrição:</span>
                <button 
                  disabled={indicationState !== "ready"}
                  onClick={() => setShowIndicationModal(true)}
                  className="text-[11px] font-bold text-teal-400 hover:underline flex items-center gap-0.5"
                >
                  <Edit3 className="w-3 h-3" /> Detalhes
                </button>
              </div>
              <span className="font-bold text-slate-200 block mt-0.5">
                {indicationState === "error"
                  ? "Não foi possível ler agora"
                  : indicationState === "loading"
                  ? "Carregando..."
                  : indication
                  ? ORIGIN_LABELS[indication.origin]
                  : "Não informado"}
              </span>
              {indication && <span className="text-[11px] text-slate-500 block">{indication.prescriber_name}</span>}
            </div>
          </div>
        )}

        {/* Feedback alert */}
        {feedbackMessage && (
          <div className="mt-4 p-3 bg-emerald-950/60 border border-emerald-700 rounded-xl text-emerald-300 text-xs flex items-center gap-2 animate-fadeIn">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <span>{feedbackMessage}</span>
          </div>
        )}
      </div>

      {/* Patient Selector Strip if multiple cases */}
      {cases.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-2 no-scrollbar">
          <span className="text-xs font-semibold text-slate-400 flex items-center gap-1 shrink-0">
            Alternar Paciente:
          </span>
          {cases.map((c) => (
            <button
              key={c.id}
              onClick={() => onSelectCase(c)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition shrink-0 flex items-center gap-1.5 ${
                currentCase?.id === c.id
                  ? "bg-teal-600 text-white shadow-sm"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700"
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>{c.patient_name}</span>
            </button>
          ))}
        </div>
      )}

      {/* Modal: Novo Prontuário */}
      {showNewCaseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-6 space-y-4 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold flex items-center gap-2 text-teal-400">
                <FolderPlus className="w-5 h-5" /> Abrir Prontuário de Musicoterapia
              </h3>
              <button onClick={() => setShowNewCaseModal(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>

            <form onSubmit={handleCreateCase} className="space-y-3 text-xs">
              <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                <legend className="font-semibold text-slate-300 mb-1.5">Quem será acompanhado?</legend>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="patient-age" checked={!isMinor} onChange={() => setIsMinor(false)} /> Pessoa adulta
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="patient-age" checked={isMinor} onChange={() => setIsMinor(true)} /> Menor de 18 anos
                </label>
              </fieldset>
              {isMinor ? (
                <GuardianAuthorization
                  professionalName={professionalName}
                  professionalRegister={professionalRegister}
                  selected={authorized}
                  onSelect={setAuthorized}
                />
              ) : (
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Nome Completo da Pessoa Acompanhada *</label>
                <input
                  type="text"
                  required
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  placeholder="Ex: Beatriz Lima Cavalcante"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-teal-500"
                />
              </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                {!isMinor && <div>
                  <label className="block font-semibold text-slate-300 mb-1">Data de Nascimento *</label>
                  <input
                    type="date"
                    required
                    value={patientBirthDate}
                    onChange={(e) => setPatientBirthDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-teal-500"
                  />
                </div>}
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Pronomes de Preferência</label>
                  <input
                    type="text"
                    value={patientPronouns}
                    onChange={(e) => setPatientPronouns(e.target.value)}
                    placeholder="ela/dela, ele/dele"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-teal-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Nº CIPTEA / Documento</label>
                  <input
                    type="text"
                    value={patientCiptea}
                    onChange={(e) => setPatientCiptea(e.target.value)}
                    placeholder="CIPTEA-CE 2026/012"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-teal-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Status Diagnóstico</label>
                  <select
                    value={patientDiagnosis}
                    onChange={(e) => setPatientDiagnosis(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-teal-500"
                  >
                    <option value="laudo_formal">Laudo Médico Formal (TEA)</option>
                    <option value="investigacao">Em Avaliação Multidisciplinar</option>
                    <option value="autodiagnosticado">Identificação Neurodivergente</option>
                    <option value="nao_informado">Não informado</option>
                  </select>
                </div>
              </div>

              <div className="border-t border-slate-800 pt-3">
                <label className="block font-semibold text-slate-300 mb-1">Musicoterapeuta Responsável Técnico</label>
                <input
                  type="text"
                  required
                  value={professionalName}
                  onChange={(e) => setProfessionalName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 mb-2 focus:outline-none focus:border-teal-500"
                />
                <input
                  type="text"
                  value={professionalRegister}
                  onChange={(e) => setProfessionalRegister(e.target.value)}
                  placeholder="CBO 2263-05 / Registro Profissional"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-teal-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowNewCaseModal(false)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl hover:bg-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving || (isMinor && !authorized)}
                  className="px-5 py-2 bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white font-bold rounded-xl shadow-md"
                >
                  Criar Prontuário
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Habilitação Profissional Musicoterapeuta */}
      {showQualificationModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold flex items-center gap-2 text-amber-400">
                <Award className="w-5 h-5" /> Habilitação Profissional do Musicoterapeuta
              </h3>
              <button onClick={() => setShowQualificationModal(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>

            <div className="p-3 bg-amber-950/30 border border-amber-800/60 rounded-xl text-[11px] text-amber-200 leading-relaxed">
              <strong>Classificação Brasileira de Ocupações (CBO 2263-05):</strong> A prática clínica de musicoterapia requer formação de nível superior (Graduação ou Especialização/Pós-Graduação Lato Sensu reconhecida pelo MEC).
            </div>

            <form onSubmit={handleSaveQualification} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Titulação Acadêmica</label>
                <input
                  type="text"
                  required
                  value={degree}
                  onChange={(e) => setDegree(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Instituição de Ensino Formadora</label>
                <input
                  type="text"
                  required
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-100"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Registro / Associação Profissional (UBAM ou Regional)</label>
                <input
                  type="text"
                  required
                  value={registerInfo}
                  onChange={(e) => setRegisterInfo(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowQualificationModal(false)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-teal-600 hover:bg-teal-500 text-white font-bold rounded-xl shadow-md disabled:opacity-50"
                >
                  Salvar Habilitação
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Indicação e Encaminhamento Clínico */}
      {showIndicationModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold flex items-center gap-2 text-teal-400">
                <Stethoscope className="w-5 h-5" /> Indicação / Prescrição Multidisciplinar
              </h3>
              <button onClick={() => setShowIndicationModal(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>

            <form onSubmit={handleSaveIndication} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Nome do Profissional Prescritor</label>
                  <input
                    type="text"
                    required
                    value={prescriberName}
                    onChange={(e) => setPrescriberName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">CRM / CRP / Registro</label>
                  <input
                    type="text"
                    value={prescriberRegister}
                    onChange={(e) => setPrescriberRegister(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Especialidade / Origem</label>
                  <select
                    value={indicationOrigin}
                    onChange={(e) => setIndicationOrigin(e.target.value as any)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-100"
                  >
                    {Object.entries(ORIGIN_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Frequência Sugerida</label>
                  <input
                    type="text"
                    value={recommendedFrequency}
                    onChange={(e) => setRecommendedFrequency(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Objetivos Destacados no Encaminhamento</label>
                <textarea
                  rows={2}
                  value={mentionedGoals}
                  placeholder="Ex.: comunicação expressiva, turnos interacionais, regulação sensorial"
                  onChange={(e) => setMentionedGoals(e.target.value)}
                  className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-teal-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowIndicationModal(false)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-teal-600 hover:bg-teal-500 text-white font-bold rounded-xl shadow-md disabled:opacity-50"
                >
                  Salvar Encaminhamento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
