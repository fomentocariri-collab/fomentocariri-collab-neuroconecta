import React, { useState } from "react";
import { Sparkles } from "lucide-react";
import { useAccess } from "../contexts/AccessContext";
import { useAccount } from "../contexts/AccountContext";
import { useCurrentUser } from "../contexts/AuthContext";
import { APPROVAL_ROLES, CHOOSABLE_ROLES, FREE_ROLES, normalizeRole, professionalTypeFor, ROLE_INFO, type AccessRole } from "../lib/access";

/**
 * Perfil de acesso em "Meu Perfil": só leitura. Trocar é um pedido a um administrador;
 * a trava está no banco (20261229010000_perfil_escolhido_uma_vez.sql).
 */
export const RoleSection: React.FC<{ onRegisterSent: (register: string) => void }> = ({ onRegisterSent }) => {
  const { userProfile, updateProfile, isAuthenticated, isOfflineMode } = useCurrentUser();
  const { isDependent } = useAccount();
  const { role } = useAccess();
  const [asking, setAsking] = useState(false);
  const [choice, setChoice] = useState<AccessRole | "">("");
  const [register, setRegister] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const requested = userProfile.requestedRole ? normalizeRole(userProfile.requestedRole) : null;
  const firstChoice = role === "visitante";
  const professional = choice !== "" && APPROVAL_ROLES.includes(choice);
  const needsApproval = professional || !firstChoice;
  const options = CHOOSABLE_ROLES.filter((r) => r !== role && r !== requested && (!isOfflineMode || FREE_ROLES.includes(r)));

  let fixedReason = "";
  if (!isAuthenticated) fixedReason = "Crie uma conta para escolher um perfil.";
  else if (isDependent) fixedReason = "O perfil desta conta é fixo.";
  else if (role === "superadmin" || role === "admin") fixedReason = "Quem administra não troca o próprio perfil por aqui.";
  else if (isOfflineMode && !firstChoice) fixedReason = "Nesta conta, que existe só neste aparelho, o perfil não muda depois de escolhido.";

  const send = async () => {
    if (!choice) return;
    if (professional && !register.trim()) return setError("Informe o registro no conselho ou a matrícula na escola.");
    setSending(true);
    setError("");
    const res = await updateProfile({
      userRole: choice,
      professionalRoleType: professionalTypeFor(choice),
      ...(professional ? { professionalRegisterNumber: register.trim() } : {}),
    });
    setSending(false);
    if (res.error) return setError("Não foi possível enviar agora. Confira a internet e tente de novo.");
    if (professional) onRegisterSent(register.trim());
    setAsking(false);
    setChoice("");
    setRegister("");
  };

  return (
    <section aria-labelledby="perfil-de-acesso" className="space-y-3 p-3.5 bg-slate-950 border border-teal-800/80 rounded-2xl">
      <h3 id="perfil-de-acesso" className="font-bold text-teal-300 text-xs flex items-center gap-1.5">
        <Sparkles className="w-4 h-4 text-teal-400" /> Perfil de acesso
      </h3>
      <div>
        <p className="text-sm font-bold text-slate-100">{ROLE_INFO[role].label}</p>
        <p className="text-xs text-slate-300 mt-0.5">{ROLE_INFO[role].description}.</p>
      </div>

      {requested && (
        <p role="status" className="p-2.5 bg-amber-950 border border-amber-700 rounded-xl text-xs text-amber-100">
          Você pediu o perfil <strong>{ROLE_INFO[requested].label}</strong>. Um administrador vai analisar.
        </p>
      )}
      {fixedReason && <p className="text-xs text-slate-300">{fixedReason}</p>}

      {!fixedReason && !asking && (
        <button
          type="button"
          onClick={() => setAsking(true)}
          className="px-3.5 py-2.5 border border-slate-600 hover:border-slate-400 text-slate-100 text-xs font-bold rounded-xl transition"
        >
          {firstChoice && !requested ? "Escolher meu perfil" : "Pedir outro perfil"}
        </button>
      )}

      {!fixedReason && asking && (
        <div className="space-y-3 pt-3 border-t border-slate-800">
          <label className="block text-xs space-y-1.5">
            <span className="font-semibold text-slate-200">Novo perfil</span>
            <select
              value={choice}
              onChange={(e) => setChoice(e.target.value as AccessRole | "")}
              className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 text-xs"
            >
              <option value="">Escolha um perfil</option>
              {options.map((r) => (
                <option key={r} value={r}>{ROLE_INFO[r].label}</option>
              ))}
            </select>
          </label>
          {professional && (
            <label className="block text-xs space-y-1.5">
              <span className="font-semibold text-slate-200">Registro no conselho ou matrícula na escola</span>
              <input
                value={register}
                maxLength={80}
                onChange={(e) => setRegister(e.target.value)}
                placeholder="Ex: CRP, CREFITO, CRFa ou matrícula"
                className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-400"
              />
              {role === "pcd" && userProfile.professionalRegisterNumber && (
                <span className="block text-amber-200">Este número entra no lugar da CIPTEA guardada no seu perfil.</span>
              )}
            </label>
          )}
          {choice && (
            <p className="text-xs text-slate-300">
              {needsApproval
                ? `Um administrador precisa aprovar. Até lá, você continua como ${ROLE_INFO[role].label.toLowerCase()}.`
                : isOfflineMode
                  ? "A escolha vale uma vez e não muda depois."
                  : "A escolha vale uma vez. Para mudar depois, um administrador precisa aprovar."}
            </p>
          )}
          {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!choice || sending}
              onClick={() => void send()}
              className="px-3.5 py-2.5 bg-teal-700 hover:bg-teal-600 disabled:opacity-50 text-white text-xs font-bold rounded-xl transition"
            >
              {sending ? "Enviando..." : needsApproval ? "Enviar pedido" : "Usar este perfil"}
            </button>
            <button
              type="button"
              onClick={() => { setAsking(false); setError(""); }}
              className="px-3.5 py-2.5 border border-slate-600 text-slate-200 text-xs font-bold rounded-xl"
            >
              Voltar
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
