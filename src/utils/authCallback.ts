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
