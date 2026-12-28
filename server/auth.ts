import type { NextFunction, Request, Response } from "express";
import { createClient } from "@supabase/supabase-js";

/** Identidade verificada. `email` só existe quando o Supabase confirmou o endereço. */
export interface Actor {
  id: string;
  email?: string;
  /** Autodeclarados no cadastro: servem para exibição, nunca para autorizar. */
  name: string;
  declaredRole: string;
}

export type VerifyToken = (token: string) => Promise<Actor | null>;

export class AuthUnavailableError extends Error {}

/** Origem do Supabase, lida só da configuração do servidor. */
export function supabaseOrigin(): string | null {
  try {
    const url = new URL(process.env.VITE_SUPABASE_URL ?? "");
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

export function supabaseVerifier(): VerifyToken {
  const origin = supabaseOrigin();
  const key = process.env.VITE_SUPABASE_ANON_KEY;
  if (!origin || !key) {
    return async () => {
      throw new AuthUnavailableError("VITE_SUPABASE_URL ou VITE_SUPABASE_ANON_KEY ausente no servidor");
    };
  }
  const client = createClient(origin, key, { auth: { persistSession: false, autoRefreshToken: false } });

  return async (token) => {
    const { data, error } = await client.auth.getUser(token);
    if (error) {
      // Falha de rede ou 5xx não significa sessão inválida.
      if (!error.status || error.status >= 500) throw new AuthUnavailableError(error.message);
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

const actors = new WeakMap<Request, Actor>();

export function requireAuth(verify: VerifyToken) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? "")?.[1];
    if (!token) {
      res.status(401).json({ error: "Faça login para continuar." });
      return;
    }
    let actor: Actor | null;
    try {
      actor = await verify(token);
    } catch (err) {
      console.error("Falha ao verificar sessão:", err instanceof Error ? err.message : err);
      res.status(503).json({ error: "Não foi possível verificar a sessão agora. Tente novamente." });
      return;
    }
    if (!actor) {
      res.status(401).json({ error: "Sessão inválida ou expirada. Entre novamente." });
      return;
    }
    actors.set(req, actor);
    next();
  };
}

export function getActor(req: Request): Actor {
  const actor = actors.get(req);
  if (!actor) throw new Error("getActor() exige requireAuth() antes da rota");
  return actor;
}

/** O app identifica a pessoa pelo e-mail nos registros atuais; o id do Supabase também vale. */
export function isSameUser(actor: Actor, id: string | undefined): boolean {
  if (!id) return false;
  return id === actor.id || (!!actor.email && id.trim().toLowerCase() === actor.email);
}
