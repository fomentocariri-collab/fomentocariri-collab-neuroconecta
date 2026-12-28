import { createClient } from "@supabase/supabase-js";
import type { Env } from "./env";
import { HttpError } from "./http";

/** Identidade verificada. `email` só existe quando o Supabase confirmou o endereço. */
export interface Actor {
  id: string;
  email?: string;
  /** Autodeclarados no cadastro: servem para exibição, nunca para autorizar. */
  name: string;
  declaredRole: string;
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
export function supabaseClient(origin: string, key: string) {
  return createClient(origin, key, {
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
    return {
      id: user.id,
      email: user.email_confirmed_at ? user.email?.toLowerCase() : undefined,
      name: String(meta.preferred_name || meta.full_name || "Usuário").slice(0, 120),
      declaredRole: meta.user_role && meta.user_role !== "superadmin" ? String(meta.user_role).slice(0, 40) : "pcd",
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
  return actor;
}

/** O app identifica a pessoa pelo e-mail nos registros atuais; o id do Supabase também vale. */
export function isSameUser(actor: Actor, id: string | undefined): boolean {
  if (!id) return false;
  return id === actor.id || (!!actor.email && id.trim().toLowerCase() === actor.email);
}
