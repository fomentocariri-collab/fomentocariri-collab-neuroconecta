export type AuthCallback = { code: string } | { error: string };

/** Aceita só a mensagem da nossa própria página /auth/callback (mesma origem). */
export function readAuthCallback(
  event: Pick<MessageEvent, "origin" | "data">,
  ownOrigin: string
): AuthCallback | null {
  if (event.origin !== ownOrigin) return null;
  const data = event.data;
  if (!data || typeof data !== "object" || data.type !== "SUPABASE_AUTH_CALLBACK") return null;
  if (typeof data.error === "string" && data.error) return { error: data.error };
  if (typeof data.code === "string" && data.code) return { code: data.code };
  return null;
}

/**
 * O Supabase devolve o login para a página inicial quando não aceita o endereço de retorno.
 * Se isso acontecer dentro do popup, entrega o resultado à janela do app e fecha esta.
 * Devolve false quando não há janela do app nesta mesma origem: aí o login segue nesta página.
 */
export function handOffToOpener(win: Window, result: { code: string | null; error: string | null }): boolean {
  const opener: Window | null = win.opener;
  try {
    // Ler a origem de uma janela de outro site lança erro.
    if (!opener || opener.closed || opener.location.origin !== win.location.origin) return false;
  } catch {
    return false;
  }
  opener.postMessage({ type: "SUPABASE_AUTH_CALLBACK", ...result }, win.location.origin);
  win.close();
  return true;
}
