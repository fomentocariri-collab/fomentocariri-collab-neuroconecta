import { createClient } from "@supabase/supabase-js";
import type { Env } from "./env";
import { HttpError } from "./http";

/**
 * Identidade verificada. `email` só existe quando o Supabase confirmou o endereço. Conta de dependente
 * não tem: o responsável digitou o e-mail e ninguém provou que é dono dele.
 */
export interface Actor {
  id: string;
  email?: string;
  /** Autodeclarado: serve para exibição, nunca para autorizar. */
  name: string;
  /** Perfil gravado no banco, já aprovado quando depende de aprovação. Assina os registros. */
  role: string;
  /** Situação da conta no banco. Só "adult" e "dependent" (menor autorizado pelo responsável) usam a API. */
  status: string;
  /** O termo de autorização para dados de menores está aprovado, ou quem pede é o superadmin testando. */
  minorsAllowed?: () => Promise<boolean>;
}

export type VerifyToken = (token: string) => Promise<Actor | null>;

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

/** Origem do Supabase, lida só da configuração do servidor. */
export function supabaseOrigin(env: Env): string | null {
  try {
    const url = new URL(env.SUPABASE_URL ?? "");
    const local = url.protocol === "http:" && LOCAL_HOSTS.includes(url.hostname);
    return url.protocol === "https:" || local ? url.origin : null;
  } catch {
    return null;
  }
}

/** O Worker atende várias pessoas ao mesmo tempo: o cliente nunca guarda sessão. */
export function supabaseClient(origin: string, key: string, token?: string) {
  return createClient(origin, key, {
    global: token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function supabaseVerifier(env: Env): VerifyToken {
  const origin = supabaseOrigin(env);
  const key = env.SUPABASE_ANON_KEY;
  if (!origin || !key) {
    return async () => {
      throw new Error("SUPABASE_URL ou SUPABASE_ANON_KEY ausente no servidor");
    };
  }
  const client = supabaseClient(origin, key);

  return async (token) => {
    const { data, error } = await client.auth.getUser(token);
    if (error) {
      // Falha de rede ou 5xx não significa sessão inválida.
      if (!error.status || error.status >= 500) throw error;
      return null;
    }
    const user = data.user;
    const meta = user.user_metadata ?? {};
    const own = supabaseClient(origin, key, token);
    const [profile, status] = await Promise.all([
      own.from("profiles").select("user_role").eq("id", user.id).maybeSingle(),
      own.rpc("my_account_status"),
    ]);
    if (profile.error) throw profile.error;
    if (status.error) throw status.error;
    return {
      id: user.id,
      email: user.email_confirmed_at && !user.app_metadata?.dependent ? user.email?.toLowerCase() : undefined,
      name: String(meta.preferred_name || meta.full_name || "Usuário").slice(0, 120),
      role: profile.data?.user_role ?? "visitante",
      status: String(status.data ?? "undeclared"),
      minorsAllowed: async () => {
        const term = await own.rpc("current_consent_term", { p_kind: "conta" });
        if (term.error) throw term.error;
        return term.data?.[0]?.usable === true;
      },
    };
  };
}

export async function authenticate(request: Request, verify: VerifyToken): Promise<Actor> {
  const token = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) throw new HttpError(401, "Faça login para continuar.");
  let actor: Actor | null;
  try {
    actor = await verify(token);
  } catch (err) {
    console.error("Falha ao verificar sessão:", err instanceof Error ? err.message : err);
    throw new HttpError(503, "Não foi possível verificar a sessão agora. Tente novamente.");
  }
  if (!actor) throw new HttpError(401, "Sessão inválida ou expirada. Entre novamente.");
  if (actor.status !== "adult" && actor.status !== "dependent") {
    throw new HttpError(403, "Esta conta ainda não está liberada. Abra o app para conferir a idade ou a autorização.");
  }
  return actor;
}

/** O app identifica a pessoa pelo e-mail nos registros atuais; o id do Supabase também vale. */
export function isSameUser(actor: Actor, id: string | undefined): boolean {
  if (!id) return false;
  return id === actor.id || (!!actor.email && id.trim().toLowerCase() === actor.email);
}
