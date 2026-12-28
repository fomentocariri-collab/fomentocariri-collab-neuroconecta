/**
 * Nome da assistente de IA. Para trocar, mude só esta linha.
 * Os textos do app usam artigo feminino ("a Lia").
 */
export const ASSISTANT_NAME = "Lia";

/** Nome com a identificação de IA, para menus e títulos. */
export const ASSISTANT_LABEL = `${ASSISTANT_NAME} (Assistente de IA)`;

const FAILURE_NOTICES: Record<string, string> = {
  limit: "A IA atingiu o limite de mensagens do plano atual. Tente de novo mais tarde.",
  overload: "O serviço de IA está sobrecarregado agora. Tente de novo em alguns minutos.",
  timeout: "A IA demorou demais para responder. Tente de novo.",
  location: "O serviço de IA recusou a região desta conexão. Se você usa VPN, desligue e tente de novo.",
  key: "A IA está fora do ar por um problema de configuração do app.",
  no_key: "A IA está fora do ar por um problema de configuração do app.",
  empty: "A IA não conseguiu responder a esta mensagem.",
};

/** Aviso para quando o servidor manda uma resposta pronta. Os motivos vêm de worker/chat.ts. */
export const failureNotice = (reason?: string): string =>
  FAILURE_NOTICES[reason ?? ""] ?? "A IA não respondeu agora.";
