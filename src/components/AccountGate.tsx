import React, { useState } from "react";
import type { GateState } from "../contexts/AccountContext";
import { useCurrentUser } from "../contexts/AuthContext";
import { isAdult, MINOR_NOTICE, REFUSED_NOTICE } from "../lib/age";
import neuroconectaLogo from "../assets/logo";
import { claimDevice, clearAuthTokens, GUEST } from "../utils/deviceData";

const MESSAGES: Partial<Record<GateState, { title: string; text: string }>> = {
  loading: { title: "Conferindo sua conta", text: "Só um momento." },
  deleted: { title: "Este cadastro foi apagado", text: `${MINOR_NOTICE} Seus dados foram apagados. Ficou só um código do seu e-mail, que impede um novo cadastro por 24 horas.` },
  age_refused: { title: "Este e-mail não pode criar conta agora", text: REFUSED_NOTICE },
  blocked_minor: {
    title: "Esta conta está bloqueada",
    text: `${MINOR_NOTICE} Se você tem 18 anos ou mais e errou a data, fale com o atendimento do NeuroConecta.`,
  },
  dependent_paused: { title: "Sua conta está pausada", text: "Quem cuida da sua conta pausou o acesso. Fale com essa pessoa para voltar a usar." },
};

/** Tela que aparece no lugar do app enquanto a conta não está liberada. */
export const AccountGate: React.FC<{
  state: GateState;
  message?: string;
  onDeclare: (date: string) => Promise<void>;
  onRetry: () => void;
}> = ({ state, message, onDeclare, onRetry }) => {
  const { signOut, isOfflineMode } = useCurrentUser();
  const [date, setDate] = useState("");
  const [asMinor, setAsMinor] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const asks = state === "undeclared" || state === "now_adult";

  const send = async () => {
    setBusy(true);
    setError("");
    try {
      await onDeclare(date);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível confirmar agora.");
    }
    setBusy(false);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const adult = isAdult(date);
    if (adult === null) return setError("Informe uma data de nascimento válida.");
    setError("");
    // Um erro de digitação apagaria a conta: menor de 18 confirma antes.
    if (adult) void send();
    else setAsMinor(true);
  };

  const leaveDeleted = () => {
    clearAuthTokens(localStorage);
    localStorage.removeItem("neuroconecta_active_user_id");
    claimDevice(localStorage, GUEST);
    window.location.replace("/");
  };

  const fixed = MESSAGES[state];
  const button = "w-full px-4 py-3 rounded-xl text-sm font-bold transition disabled:opacity-50";
  const primary = `${button} bg-teal-700 hover:bg-teal-600 text-white`;
  const secondary = `${button} border border-slate-600 hover:bg-slate-800 text-slate-100`;

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4 font-sans">
      <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl p-6 space-y-5" aria-live="polite">
        <img src={neuroconectaLogo} alt="NeuroConecta" className="w-14 h-14 object-contain bg-white rounded-xl p-1.5" />

        {asks && !asMinor && (
          <form onSubmit={submit} className="space-y-4">
            <h1 className="text-lg font-bold">{state === "now_adult" ? "Você completou 18 anos" : "Qual é a sua data de nascimento?"}</h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              {state === "now_adult"
                ? "A partir de agora a conta é só sua, e quem cuidava dela não tem mais acesso. Confirme sua data de nascimento para continuar."
                : "Usamos a data só para saber se a conta é de uma pessoa adulta. Ela não fica guardada no servidor."}
            </p>
            <label className="block text-sm font-semibold space-y-1.5">
              <span>Data de nascimento</span>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-3 bg-slate-950 border border-slate-600 rounded-xl text-base text-slate-100 [color-scheme:dark]"
              />
            </label>
            {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
            <button type="submit" disabled={busy} className={primary}>{busy ? "Confirmando..." : "Confirmar"}</button>
            <button type="button" onClick={() => void signOut()} className={secondary}>Sair</button>
          </form>
        )}

        {asks && asMinor && (
          <div className="space-y-4">
            <h1 className="text-lg font-bold">Você tem menos de 18 anos?</h1>
            <p className="text-sm text-slate-300 leading-relaxed">{MINOR_NOTICE}</p>
            {!isOfflineMode && <p className="text-sm text-slate-300 leading-relaxed">Se confirmar, este cadastro será encerrado e este e-mail não poderá criar conta por 24 horas.</p>}
            {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
            <button type="button" onClick={() => setAsMinor(false)} className={primary}>Errei a data, quero corrigir</button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void (isOfflineMode ? signOut() : send())}
              className={secondary}
            >
              Sim, tenho menos de 18 anos
            </button>
          </div>
        )}

        {fixed && (
          <div className="space-y-4">
            <h1 className="text-lg font-bold">{fixed.title}</h1>
            <p className="text-sm text-slate-300 leading-relaxed">{fixed.text}</p>
            {(state === "deleted" || state === "age_refused") && <button type="button" onClick={leaveDeleted} className={primary}>Voltar ao início</button>}
            {(state === "blocked_minor" || state === "dependent_paused") && (
              <button type="button" onClick={() => void signOut()} className={primary}>Sair</button>
            )}
          </div>
        )}

        {state === "error" && (
          <div className="space-y-4">
            <h1 className="text-lg font-bold">Não foi possível conferir sua conta</h1>
            <p className="text-sm text-slate-300 leading-relaxed">{message || "Tente de novo em instantes."}</p>
            <button type="button" onClick={onRetry} className={primary}>Tentar de novo</button>
            <button type="button" onClick={() => void signOut()} className={secondary}>Sair</button>
          </div>
        )}
      </div>
    </main>
  );
};
