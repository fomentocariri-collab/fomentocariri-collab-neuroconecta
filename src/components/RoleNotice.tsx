import React, { useState } from "react";
import { useAccess } from "../contexts/AccessContext";
import { useCurrentUser } from "../contexts/AuthContext";
import { APPROVAL_ROLES, CHOOSABLE_ROLES, normalizeRole, professionalTypeFor, ROLE_INFO, type AccessRole } from "../lib/access";

/** Pergunta o perfil a quem entrou sem escolher (login Google) e avisa quem espera aprovação. */
export const RoleNotice: React.FC = () => {
  const { userProfile, updateProfile, isAuthenticated, isOfflineMode } = useCurrentUser();
  const { role } = useAccess();
  const [choice, setChoice] = useState<AccessRole | null>(null);
  const [register, setRegister] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [dismissed, setDismissed] = useState(false);

  if (!isAuthenticated) return null;

  if (userProfile.requestedRole) {
    return (
      <p role="status" className="no-print mx-4 mt-3 p-3 bg-amber-950 border border-amber-700 rounded-2xl text-amber-100 text-xs">
        Seu pedido para usar o perfil <strong>{ROLE_INFO[normalizeRole(userProfile.requestedRole)].label}</strong> aguarda a aprovação de um
        administrador. Até lá, você usa o app como {ROLE_INFO[role].label.toLowerCase()}.
      </p>
    );
  }
  if (role !== "visitante" || dismissed) return null;

  const needsApproval = choice !== null && APPROVAL_ROLES.includes(choice);
  const options = isOfflineMode ? CHOOSABLE_ROLES.filter((c) => !APPROVAL_ROLES.includes(c)) : CHOOSABLE_ROLES;

  const save = async () => {
    if (!choice) return;
    setSaving(true);
    setError("");
    const res = await updateProfile({
      userRole: choice,
      professionalRoleType: professionalTypeFor(choice),
      ...(needsApproval ? { professionalRegisterNumber: register.trim() || undefined } : {}),
    });
    if (res.error) setError(res.error);
    setSaving(false);
  };

  return (
    <section aria-labelledby="escolha-perfil" className="no-print mx-4 mt-3 p-5 bg-slate-900 border border-teal-700 rounded-2xl text-slate-100 space-y-4">
      <div>
        <h2 id="escolha-perfil" className="text-base font-bold">Como você vai usar o NeuroConecta?</h2>
        <p className="text-xs text-slate-300 mt-1">O menu mostra só o que serve para o seu perfil. Escolha com calma:{" "}
          {isOfflineMode ? "depois, o perfil não muda." : "para mudar depois, um administrador precisa aprovar."}</p>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {options.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={choice === c}
            onClick={() => setChoice(c)}
            className={`p-3 text-left rounded-xl border transition ${
              choice === c ? "bg-teal-950 border-teal-400" : "bg-slate-950 border-slate-700 hover:border-slate-500"
            }`}
          >
            <span className="block text-xs font-bold">{ROLE_INFO[c].label}</span>
            <span className="block text-xs text-slate-300 mt-0.5">{ROLE_INFO[c].description}</span>
          </button>
        ))}
      </div>
      {needsApproval && (
        <label className="block text-xs space-y-1.5">
          <span className="font-semibold">Registro no conselho ou matrícula na escola</span>
          <input
            value={register}
            maxLength={80}
            onChange={(e) => setRegister(e.target.value)}
            placeholder="Ex: CRP, CREFITO, CRFa ou matrícula"
            className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-400"
          />
          <span className="block text-slate-300">Este perfil precisa da aprovação de um administrador.</span>
        </label>
      )}
      {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={saving || !choice}
          onClick={save}
          className="px-4 py-2.5 bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white text-xs font-bold rounded-xl"
        >
          {saving ? "Salvando..." : needsApproval ? "Pedir este perfil" : "Usar este perfil"}
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="px-4 py-2.5 border border-slate-600 text-slate-200 text-xs font-bold rounded-xl"
        >
          Continuar como visitante
        </button>
      </div>
    </section>
  );
};
