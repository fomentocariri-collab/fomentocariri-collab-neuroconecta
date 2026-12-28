import { useCallback, useEffect, useState } from "react";
import type { ReceivedGrant, SchoolChannel, SchoolFamilyMessage, SchoolFamilyNoteType, ShareGrant } from "../types";
import { authHeaders } from "./lote1Client";

/** Dados de outras pessoas: sempre do servidor, sem cópia no aparelho. Um acesso encerrado some na hora. */
export async function api<T>(method: string, path: string, body?: object): Promise<T> {
  const headers = await authHeaders();
  if (!headers.Authorization) throw new Error("Entre com a sua conta para continuar.");
  const res = await fetch(path, { method, headers, body: body && JSON.stringify(body) }).catch(() => {
    throw new Error("Sem conexão com o servidor.");
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "O servidor não confirmou. Tente de novo.");
  return data as T;
}

const CHANGED = "neuroconecta:school-messages";
const changed = () => window.dispatchEvent(new Event(CHANGED));

export const schoolMessages = {
  channels: () => api<{ channels: SchoolChannel[] }>("GET", "/api/school-channels").then((r) => r.channels),

  open: (input: { personName: string; about: NonNullable<ShareGrant["about"]>; authorized: boolean; schoolName: string; schoolEmail: string }) =>
    api<{ channel: ShareGrant }>("POST", "/api/school-channels", input).then((r) => r.channel),

  close: (id: string) => api("PATCH", `/api/share-grants/${encodeURIComponent(id)}/revoke`),

  list: (channelId: string) =>
    api<{ messages: SchoolFamilyMessage[] }>("GET", `/api/school-family-comm/${encodeURIComponent(channelId)}`).then((r) => r.messages),

  async markRead(channelId: string) {
    await api("PATCH", `/api/school-channels/${encodeURIComponent(channelId)}/read`);
    changed();
  },

  send(channelId: string, type: SchoolFamilyNoteType, content: string) {
    const now = new Date();
    return api<{ message: SchoolFamilyMessage }>("POST", "/api/school-family-comm", {
      subjectId: channelId,
      authorContext: "familia", // o servidor troca pelo lado verdadeiro de quem escreve
      type,
      title: "Recado",
      content,
      date: now.toLocaleDateString("pt-BR"),
      time: now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
    }).then((r) => r.message);
  },

  sharedWithMe: () => api<{ grants: ReceivedGrant[] }>("GET", "/api/shared-with-me").then((r) => r.grants),
};

/** Quantos recados ainda não foram lidos. Confere ao abrir o app e ao voltar para a janela. */
export function useUnreadMessages(enabled: boolean): number {
  const [unread, setUnread] = useState(0);
  const check = useCallback(() => {
    schoolMessages.channels().then(
      (channels) => setUnread(channels.reduce((sum, c) => sum + c.unread, 0)),
      () => {} // o aviso de falha é da tela de recados
    );
  }, []);
  useEffect(() => {
    if (!enabled) return setUnread(0);
    check();
    window.addEventListener("focus", check);
    window.addEventListener(CHANGED, check);
    return () => {
      window.removeEventListener("focus", check);
      window.removeEventListener(CHANGED, check);
    };
  }, [enabled, check]);
  return unread;
}
