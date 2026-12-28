import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { AccountGate } from "../components/AccountGate";
import { isAdult } from "../lib/age";
import { consentService, takeBirthDate, type AccountStatus } from "../services/consentService";
import { useCurrentUser } from "./AuthContext";

/** deleted: o cadastro de um menor foi apagado. error: não deu para conferir. */
export type GateState = AccountStatus | "loading" | "deleted" | "error";

const AccountContext = createContext<{ isDependent: boolean }>({ isDependent: false });
const OPEN: GateState[] = ["adult", "dependent"];
const cacheKey = (id: string) => `neuroconecta_account_status_${id}`;

/** Nenhuma conta usa o app antes de o banco dizer que é de adulto ou de menor autorizado. */
export const AccountProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, userProfile, isOfflineMode, updateProfile } = useCurrentUser();
  const [server, setServer] = useState<{ id: string; state: GateState; message?: string } | null>(null);
  const id = user?.id;

  const apply = useCallback((userId: string, state: GateState, message?: string) => {
    if (OPEN.includes(state)) localStorage.setItem(cacheKey(userId), state);
    else if (state !== "error") localStorage.removeItem(cacheKey(userId));
    setServer({ id: userId, state, message });
  }, []);

  const check = useCallback(async () => {
    if (!id || isOfflineMode) return;
    try {
      let state: GateState = await consentService.myStatus();
      const informed = takeBirthDate();
      if (state === "undeclared" && informed) state = await consentService.declareBirthDate(informed);
      if (state === "age_refused") await consentService.closeRefused();
      apply(id, state);
    } catch (e) {
      const message = e instanceof Error ? e.message : "";
      // Sem internet, vale a última resposta do banco: os dados continuam protegidos lá.
      const last = localStorage.getItem(cacheKey(id)) as GateState | null;
      if (last && message.startsWith("Sem conexão")) setServer({ id, state: last });
      else apply(id, "error", message);
    }
  }, [id, isOfflineMode, apply]);

  useEffect(() => {
    void check();
  }, [check]);

  const declare = async (date: string) => {
    if (isOfflineMode) {
      // Conta que só existe neste aparelho: nada vai ao servidor.
      if (isAdult(date)) await updateProfile({ birthDate: date });
      return;
    }
    const state = await consentService.declareBirthDate(date);
    if (state === "age_refused") await consentService.closeRefused();
    // Recarrega para buscar os registros, que até aqui estavam fechados.
    if (state === "adult") window.location.reload();
    else apply(id!, state);
  };

  let state: GateState = "loading";
  if (!user) state = "adult"; // visitante: sem conta, nada sai do aparelho
  else if (isOfflineMode) state = isAdult(userProfile.birthDate) ? "adult" : "undeclared";
  else if (server?.id === id) state = server!.state;

  if (!OPEN.includes(state)) {
    return <AccountGate state={state} message={server?.message} onDeclare={declare} onRetry={check} />;
  }
  return <AccountContext.Provider value={{ isDependent: state === "dependent" }}>{children}</AccountContext.Provider>;
};

export const useAccount = () => useContext(AccountContext);
