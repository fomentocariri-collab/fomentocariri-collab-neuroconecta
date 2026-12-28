import type { ChatMessage } from "../types";

/**
 * O que sai do app para a IA. A saudação e as respostas prontas são montadas no aparelho e
 * citam o nome da pessoa: ficam fora.
 */
export function messagesForAi(messages: ChatMessage[]): Pick<ChatMessage, "role" | "content">[] {
  return messages
    .filter((m) => m.role === "user" || (m.id !== "msg-welcome" && !m.notice))
    .map(({ role, content }) => ({ role, content }));
}
