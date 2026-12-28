import React, { useState, useEffect, useMemo } from "react";
import { 
  FileText, 
  Download, 
  Printer, 
  ShieldCheck, 
  CheckCircle2, 
  Sparkles, 
  Award, 
  Calendar, 
  UserCheck, 
  Lock,
  Filter,
  Target
} from "lucide-react";
import { MusicotherapyCase, MusicotherapyGoal, MusicotherapyReportVersion } from "../../types/musicotherapy";
import { MusicTherapySession } from "../../types";
import { jsPDF } from "jspdf";
import { isSigned, localDate } from "../../data/musicTherapyData";
import { useClinicalData } from "../../hooks/useClinicalData";
import { musicotherapyService } from "../../services/musicotherapyService";
import { notifyNotSaved } from "../../utils/saveNotice";
import { ClinicalLoadGate } from "./ClinicalLoadGate";

const DIAGNOSIS_LABELS: Record<string, string> = {
  laudo_formal: "Laudo Médico Formal (TEA)",
  investigacao: "Em Avaliação Multidisciplinar",
  autodiagnosticado: "Identificação Neurodivergente",
};
const day = (iso?: string | null) => (iso ? iso.split("-").reverse().join("/") : "Não informada");

interface MusicTherapyReportGeneratorProps {
  currentCase: MusicotherapyCase;
  sessions: MusicTherapySession[];
  isDark?: boolean;
}

export const MusicTherapyReportGenerator: React.FC<MusicTherapyReportGeneratorProps> = ({
  currentCase,
  sessions,
  isDark = true,
}) => {
  const [periodStart, setPeriodStart] = useState<string>(
    currentCase.start_date
  );
  const [periodEnd, setPeriodEnd] = useState<string>(
    localDate()
  );

  const { data, setData, state, reload } = useClinicalData<{
    goals: MusicotherapyGoal[];
    last: MusicotherapyReportVersion | null;
    assessments: number;
  }>(
    currentCase.id,
    async () => {
      const [goals, last, assessments] = await Promise.all([
        musicotherapyService.getGoals(currentCase.id),
        musicotherapyService.getLatestReport(currentCase.id),
        musicotherapyService.getAssessments(currentCase.id),
      ]);
      return { goals, last, assessments: assessments.length };
    },
    { goals: [], last: null, assessments: 0 }
  );
  const { goals, last } = data;

  const periodSessions = useMemo(
    () => sessions.filter((s) => isSigned(s) && s.date >= periodStart && s.date <= periodEnd),
    [sessions, periodStart, periodEnd]
  );

  const [clinicalSynthesis, setClinicalSynthesis] = useState("");
  const [recommendations, setRecommendations] = useState("");

  // Parte do último relatório exportado, se houver.
  useEffect(() => {
    if (state !== "ready" || !last) return;
    setClinicalSynthesis(last.professional_synthesis);
    setRecommendations(last.recommendations_continuity);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const diagnosis = DIAGNOSIS_LABELS[currentCase.patient_diagnosis_status ?? ""] ?? "Não informado";
  const register = currentCase.professional_register || "Registro não informado";

  const [isGenerating, setIsGenerating] = useState(false);

  const handleDownloadPdf = async () => {
    setIsGenerating(true);
    // Primeiro registra a versão: o PDF entregue tem de existir também no prontuário.
    try {
      const saved = await musicotherapyService.saveReport({
        report_id: crypto.randomUUID(),
        version: (last?.version ?? 0) + 1,
        patient_id: currentCase.patient_id,
        patient_name: currentCase.patient_name,
        case_id: currentCase.id,
        period_start: periodStart,
        period_end: periodEnd,
        generated_by: currentCase.professional_id,
        status: "signed",
        professional_synthesis: clinicalSynthesis.trim(),
        recommendations_continuity: recommendations.trim(),
        included_sections: ["identificacao", "responsavel", "plano", "parecer", "recomendacoes"],
        provenance_summary: {
          evaluations_count: data.assessments,
          plans_count: goals.length ? 1 : 0,
          sessions_count: periodSessions.length,
          indicators_count: 0,
        },
      });
      setData((prev) => ({ ...prev, last: saved }));
    } catch (e) {
      notifyNotSaved("Relatório de musicoterapia", `${e instanceof Error ? e.message : ""} O PDF não foi gerado.`.trim());
      setIsGenerating(false);
      return;
    }
    try {
      const doc = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
      });
      
      const margin = 18;
      const pageWidth = doc.internal.pageSize.getWidth();
      const contentWidth = pageWidth - margin * 2;
      let y = 18;

      // Cabeçalho Institucional
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text("NEUROCONECTA • PLATAFORMA CLÍNICA MULTIDISCIPLINAR", margin, y);
      y += 5;

      doc.setFontSize(10);
      doc.setTextColor(13, 148, 136); // teal-600
      doc.text("RELATÓRIO CLÍNICO LONGITUDINAL DE MUSICOTERAPIA", margin, y);
      y += 4;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text("Protocolo Clínico NC-MT1 • CBO 2263-05 (Musicoterapeuta) • UBAM", margin, y);
      y += 3;
      doc.setDrawColor(204, 251, 241);
      doc.line(margin, y, pageWidth - margin, y);
      y += 6;

      // 1. Identificação
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text("1. IDENTIFICAÇÃO DA PESSOA ACOMPANHADA", margin, y);
      y += 4.5;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      doc.text(`Nome: ${currentCase.patient_name}`, margin, y);
      y += 4;
      doc.text(`Data de Nasc.: ${day(currentCase.patient_birth_date)} | Pronomes: ${currentCase.patient_pronouns || "Não informados"}`, margin, y);
      y += 4;
      doc.text(`CIPTEA / Reg.: ${currentCase.patient_ciptea || "Não informada"} | Diagnóstico: ${diagnosis}`, margin, y);
      y += 4;
      doc.text(`Período de Referência: ${day(periodStart)} a ${day(periodEnd)} (${periodSessions.length} sessões assinadas)`, margin, y);
      y += 6;

      // 2. Responsável Técnico
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text("2. RESPONSÁVEL TÉCNICO", margin, y);
      y += 4.5;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      doc.text(`Musicoterapeuta: ${currentCase.professional_name}`, margin, y);
      y += 4;
      doc.text(`Habilitação Profissional: ${register}`, margin, y);
      y += 6;

      // 3. Metas do PTS-MT (Reais e Dinâmicas)
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text("3. SÍNTESE DO PLANO TERAPÊUTICO SINGULAR (PTS-MT)", margin, y);
      y += 4.5;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      if (goals.length === 0) {
        doc.text("Nenhuma meta cadastrada no PTS.", margin, y);
        y += 5;
      } else {
        goals.forEach((g, idx) => {
          const statusText = 
            g.status === "achieved" ? "Consolidada" :
            g.status === "partially_achieved" ? "Em progresso consistente" : "Ativa";
          const goalLine = `• Meta ${idx + 1} (${g.domain.replace("_", " ")}): ${g.description} [Status: ${statusText}]`;
          const split = doc.splitTextToSize(goalLine, contentWidth);
          doc.text(split, margin, y);
          y += split.length * 4 + 1;
        });
      }
      y += 3;

      // 4. Parecer Clínico Longitudinal
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text("4. PARECER CLÍNICO LONGITUDINAL", margin, y);
      y += 4.5;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      const splitSynthesis = doc.splitTextToSize(clinicalSynthesis, contentWidth);
      doc.text(splitSynthesis, margin, y);
      y += splitSynthesis.length * 4 + 6;

      // 5. Recomendações
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text("5. RECOMENDAÇÕES DE CONTINUIDADE", margin, y);
      y += 4.5;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      const splitRecs = doc.splitTextToSize(recommendations, contentWidth);
      doc.text(splitRecs, margin, y);
      y += splitRecs.length * 4 + 10;

      // Rodapé de Assinatura
      doc.setDrawColor(203, 213, 225);
      doc.line(margin + 25, y, pageWidth - margin - 25, y);
      y += 4.5;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text(currentCase.professional_name, pageWidth / 2, y, { align: "center" });
      y += 3.5;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(register, pageWidth / 2, y, { align: "center" });
      y += 3.5;
      doc.text(`Documento emitido eletronicamente via NeuroConecta em ${new Date().toLocaleDateString("pt-BR")}`, pageWidth / 2, y, { align: "center" });

      // Salva arquivo
      doc.save(`Relatorio_Musicoterapia_${currentCase.patient_name.replace(/\s+/g, "_")}.pdf`);
    } catch (err) {
      console.error(err);
      alert("Erro ao gerar PDF.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <ClinicalLoadGate state={state} onRetry={reload}>
    <div className="space-y-6">
      {/* Header */}
      <div className={`p-6 rounded-2xl border shadow-sm ${
        isDark ? "bg-slate-900 border-slate-800 text-slate-100" : "bg-white border-slate-200 text-slate-900"
      }`}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/20">
                Documento Clínico Oficial
              </span>
              <span className="text-xs text-slate-400">Pessoa Acompanhada: <strong>{currentCase.patient_name}</strong></span>
            </div>
            <h2 className="text-xl font-black mt-1 flex items-center gap-2">
              <FileText className="w-5 h-5 text-teal-600 dark:text-teal-400" />
              Relatório Clínico Longitudinal de Musicoterapia
            </h2>
            <p className="text-xs text-slate-400">
              Síntese avaliativa pericial com fundamentação em evidências para famílias, planos de saúde e equipe multidisciplinar.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-xl transition flex items-center gap-1.5 border border-slate-700 shadow-sm"
              title="Imprimir relatório"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isGenerating || !clinicalSynthesis.trim()}
              title={clinicalSynthesis.trim() ? undefined : "Escreva o parecer clínico para exportar"}
              className="px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white font-bold rounded-xl text-xs transition flex items-center gap-1.5 shadow-sm disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isGenerating ? "Gerando PDF..." : "Exportar PDF Oficial"}</span>
            </button>
          </div>
        </div>

        {/* Filtros de Período e Parâmetros */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 text-xs">
          <div>
            <label className="text-slate-400 font-semibold block text-[11px] mb-1">Data Inicial do Período:</label>
            <input
              type="date"
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
              className="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 text-xs focus:outline-none focus:border-teal-500"
            />
          </div>

          <div>
            <label className="text-slate-400 font-semibold block text-[11px] mb-1">Data Final do Período:</label>
            <input
              type="date"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              className="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 text-xs focus:outline-none focus:border-teal-500"
            />
          </div>

          <div className="flex flex-col justify-end">
            <div className="p-2 bg-slate-950 border border-slate-800 rounded-xl text-[11px] text-teal-400 font-semibold text-center">
              {periodSessions.length} {periodSessions.length === 1 ? "sessão vinculada" : "sessões vinculadas"} no período
            </div>
          </div>
        </div>
      </div>

      {/* Visualização do Relatório (Prontuário Formatado) */}
      <div className={`p-8 rounded-3xl border shadow-lg space-y-6 ${
        isDark ? "bg-slate-950 border-slate-800 text-slate-100" : "bg-white border-slate-200 text-slate-900"
      }`}>
        {/* Cabeçalho do Laudo */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-6 border-b border-slate-800 gap-4">
          <div className="space-y-1">
            <span className="text-[10px] uppercase tracking-widest font-black text-teal-500">
              Prontuário Clínico Especializado • CBO 2263-05
            </span>
            <h1 className="text-lg sm:text-xl font-black">
              RELATÓRIO DE EVOLUÇÃO EM MUSICOTERAPIA
            </h1>
            <p className="text-xs text-slate-400">
              Protocolo NC-MT1 • Associação Brasileira de Musicoterapia (UBAM)
            </p>
          </div>
          <div className="text-right">
            <span className="text-[11px] font-bold text-slate-300 block">
              Emissão: {new Date().toLocaleDateString("pt-BR")}
            </span>
            <span className="text-[10px] text-teal-400 font-mono">
              {last ? `Última versão exportada: ${last.version}` : "Ainda não exportado"}
            </span>
          </div>
        </div>

        {/* 1. Identificação */}
        <div className="space-y-2 text-xs">
          <h3 className="font-bold text-teal-400 uppercase tracking-wide text-[11px]">
            1. Identificação da Pessoa Acompanhada
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 bg-slate-900/60 rounded-xl border border-slate-800">
            <div>
              <span className="text-slate-500 block">Nome Completo:</span>
              <strong className="text-slate-200">{currentCase.patient_name}</strong>
            </div>
            <div>
              <span className="text-slate-500 block">Data de Nascimento:</span>
              <span className="text-slate-200">{day(currentCase.patient_birth_date)}</span>
            </div>
            <div>
              <span className="text-slate-500 block">CIPTEA:</span>
              <span className="text-slate-200">{currentCase.patient_ciptea || "Não informada"}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Pronomes:</span>
              <span className="text-slate-200">{currentCase.patient_pronouns || "Não informados"}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Diagnóstico:</span>
              <span className="text-slate-200">{diagnosis}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Início das Sessões:</span>
              <span className="text-slate-200">{day(currentCase.start_date)}</span>
            </div>
          </div>
        </div>

        {/* 2. Responsável Técnico */}
        <div className="space-y-2 text-xs">
          <h3 className="font-bold text-teal-400 uppercase tracking-wide text-[11px]">
            2. Identificação do Musicoterapeuta Responsável
          </h3>
          <div className="p-3 bg-slate-900/60 rounded-xl border border-slate-800 flex items-center justify-between">
            <div>
              <strong className="text-slate-200 text-sm block">{currentCase.professional_name}</strong>
              <span className="text-teal-400 text-xs font-semibold">
                {register}
              </span>
            </div>
          </div>
        </div>

        {/* 3. Metas do PTS-MT Reais */}
        <div className="space-y-2 text-xs">
          <h3 className="font-bold text-teal-400 uppercase tracking-wide text-[11px]">
            3. Síntese do Plano Terapêutico Singular (PTS-MT)
          </h3>
          <div className="space-y-2 p-3 bg-slate-900/60 rounded-xl border border-slate-800">
            {goals.length === 0 ? (
              <p className="text-slate-500 italic">Nenhuma meta associada.</p>
            ) : (
              goals.map((g, idx) => (
                <div key={g.id} className="flex items-start justify-between gap-2 border-b border-slate-800/80 pb-1.5 last:border-b-0 last:pb-0">
                  <div>
                    <span className="font-semibold text-slate-200">
                      Meta {idx + 1} ({g.domain.replace("_", " ")}):
                    </span>{" "}
                    <span className="text-slate-300">{g.description}</span>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      <strong>Base:</strong> {g.baseline} | <strong>Alvo:</strong> {g.target}
                    </div>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase shrink-0 ${
                    g.status === "achieved" ? "bg-emerald-950 text-emerald-300 border border-emerald-800" :
                    g.status === "partially_achieved" ? "bg-amber-950 text-amber-300 border border-amber-800" :
                    "bg-slate-900 text-slate-400 border border-slate-800"
                  }`}>
                    {g.status === "achieved" ? "Consolidada" : g.status === "partially_achieved" ? "Em progresso" : "Ativa"}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* 4. Parecer Clínico Editável */}
        <div className="space-y-2 text-xs">
          <h3 className="font-bold text-teal-400 uppercase tracking-wide text-[11px]">
            4. Parecer Clínico e Evolução Longitudinal
          </h3>
          <textarea
            rows={4}
            value={clinicalSynthesis}
            onChange={(e) => setClinicalSynthesis(e.target.value)}
            placeholder="Escreva o parecer clínico do período."
            className="w-full p-3 bg-slate-900 border border-slate-800 rounded-xl text-slate-200 leading-relaxed focus:outline-none focus:border-teal-500"
          />
        </div>

        {/* 5. Recomendações */}
        <div className="space-y-2 text-xs">
          <h3 className="font-bold text-teal-400 uppercase tracking-wide text-[11px]">
            5. Recomendações Multidisciplinares e Escolares
          </h3>
          <textarea
            rows={3}
            value={recommendations}
            onChange={(e) => setRecommendations(e.target.value)}
            placeholder="Escreva as recomendações."
            className="w-full p-3 bg-slate-900 border border-slate-800 rounded-xl text-slate-200 leading-relaxed focus:outline-none focus:border-teal-500"
          />
        </div>

        {/* Assinatura Eletrônica e Certificação */}
        <div className="pt-6 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 text-emerald-400 font-semibold">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <span>Cada PDF exportado fica registrado no prontuário como uma nova versão. Assine o documento antes de entregar.</span>
          </div>

          <div className="text-center sm:text-right border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-800">
            <div className="font-bold text-slate-200">{currentCase.professional_name}</div>
            <div className="text-[11px] text-teal-400">{register}</div>
          </div>
        </div>
      </div>
    </div>
    </ClinicalLoadGate>
  );
};
