import { z } from "zod";
import { supabaseClient, supabaseOrigin, type Actor } from "./auth";
import type { Env } from "./env";
import { HttpError, json, parse, readJson } from "./http";

/**
 * Contas de crianças e adolescentes, criadas pelo responsável dentro da própria conta.
 * Só aqui porque criar login e trocar senha de outra pessoa exigem a chave secreta.
 * As regras (idade, termo, limite) estão no banco: 20261228230000_consentimento_menores.sql.
 */
export interface DependentAccounts {
  /** Lança HttpError com o motivo se o banco recusar. */
  check(guardianId: string, birthDate: string, termVersion: string): Promise<void>;
  /** Devolve null se o e-mail já tem conta. */
  createLogin(email: string, password: string, name: string): Promise<string | null>;
  register(guardianId: string, userId: string, body: NewDependent): Promise<void>;
  deleteLogin(userId: string): Promise<void>;
  isMine(guardianId: string, userId: string): Promise<boolean>;
  setPassword(userId: string, password: string): Promise<void>;
}

const password = z.string().min(10).max(72).regex(/\p{L}/u).regex(/\d/);
export const newDependentBody = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  birthDate: z.iso.date(),
  password,
  relationship: z.enum(["mae", "pai", "tutor", "guardiao"]),
  termVersion: z.string().min(1).max(40),
  declared: z.literal(true),
});
export type NewDependent = z.output<typeof newDependentBody>;

/** Mensagem escrita na migração para a pessoa ler (P0001). O resto é falha nossa. */
function refuse(error: { code?: string; message: string } | null) {
  if (!error) return;
  if (error.code === "P0001") throw new HttpError(400, error.message);
  throw new Error(`Banco recusou: ${error.code ?? ""} ${error.message}`);
}

export function supabaseDependents(env: Env): DependentAccounts {
  const origin = supabaseOrigin(env);
  if (!origin || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY ausente no servidor");
  }
  const db = supabaseClient(origin, env.SUPABASE_SERVICE_ROLE_KEY);
  return {
    async check(guardian, birthDate, termVersion) {
      refuse((await db.rpc("check_new_dependent", { p_guardian: guardian, p_birth_date: birthDate, p_term_version: termVersion })).error);
    },
    async createLogin(email, pass, name) {
      const { data, error } = await db.auth.admin.createUser({
        email,
        password: pass,
        email_confirm: true,
        user_metadata: { preferred_name: name, user_role: "pcd" },
        // Só o servidor grava app_metadata. O e-mail não foi confirmado: nunca vale como identidade.
        app_metadata: { dependent: true },
      });
      if (error?.code === "email_exists") return null;
      if (error?.code === "weak_password") throw new HttpError(400, "Escolha uma senha mais difícil de adivinhar.");
      if (error) throw error;
      return data.user.id;
    },
    async register(guardian, userId, body) {
      refuse(
        (
          await db.rpc("register_dependent", {
            p_guardian: guardian,
            p_user: userId,
            p_name: body.name,
            p_birth_date: body.birthDate,
            p_relationship: body.relationship,
            p_term_version: body.termVersion,
          })
        ).error
      );
    },
    async deleteLogin(userId) {
      const { error } = await db.auth.admin.deleteUser(userId);
      if (error) throw error;
    },
    async isMine(guardian, userId) {
      const { data, error } = await db.rpc("is_my_dependent", { p_guardian: guardian, p_user: userId });
      refuse(error);
      return data === true;
    },
    async setPassword(userId, pass) {
      const { error } = await db.auth.admin.updateUserById(userId, { password: pass });
      if (error) throw error;
    },
  };
}

export async function handleDependents(request: Request, actor: Actor, open: () => DependentAccounts): Promise<Response | null> {
  if (request.method !== "POST") return null;
  const { pathname } = new URL(request.url);

  if (pathname === "/api/dependents") {
    const body = parse(newDependentBody, await readJson(request));
    const accounts = open();
    await accounts.check(actor.id, body.birthDate, body.termVersion);
    const userId = await accounts.createLogin(body.email, body.password, body.name);
    if (!userId) throw new HttpError(409, "Este e-mail não pode ser usado. Escolha outro.");
    try {
      await accounts.register(actor.id, userId, body);
    } catch (err) {
      // Sem o consentimento registrado, a conta não pode existir.
      await accounts.deleteLogin(userId).catch((e) => console.error("Conta de dependente sem registro ficou no ar:", userId, e));
      throw err;
    }
    return json({ id: userId }, 201);
  }

  const id = /^\/api\/dependents\/([0-9a-f-]{36})\/password$/.exec(pathname)?.[1];
  if (!id) return null;
  const body = parse(z.object({ password }), await readJson(request));
  const accounts = open();
  if (!(await accounts.isMine(actor.id, id))) throw new HttpError(404, "Dependente não encontrado.");
  await accounts.setPassword(id, body.password);
  return json({ success: true });
}
