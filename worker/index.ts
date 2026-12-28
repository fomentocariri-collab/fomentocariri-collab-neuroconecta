import { authenticate, supabaseOrigin, supabaseVerifier, type VerifyToken } from "./auth";
import { authCallbackPage } from "./authCallback";
import { handleChat } from "./chat";
import { handleDependents, supabaseDependents, type DependentAccounts } from "./dependents";
import type { Env } from "./env";
import { ForbiddenError, HttpError, json } from "./http";
import { handleLote1 } from "./lote1Routes";
import { supabaseRecords, type RecordStore } from "./records";

/** Trocadas só nos testes. */
export interface Dependencies {
  verifier(env: Env): VerifyToken;
  records(env: Env): RecordStore;
  dependents(env: Env): DependentAccounts;
}

const production: Dependencies = { verifier: supabaseVerifier, records: supabaseRecords, dependents: supabaseDependents };

/** Diagnóstico do provedor Google. Consulta só o projeto configurado no servidor. */
async function checkGoogleProvider(request: Request, env: Env): Promise<Response> {
  const key = request.headers.get("CF-Connecting-IP") ?? "local";
  if (env.DIAGNOSTIC_LIMITER && !(await env.DIAGNOSTIC_LIMITER.limit({ key })).success) {
    throw new HttpError(429, "Muitas tentativas. Aguarde um minuto.");
  }
  const origin = supabaseOrigin(env);
  if (!origin) return json({ enabled: false, message: "Supabase não configurado no servidor." });
  try {
    const check = await fetch(`${origin}/auth/v1/authorize?provider=google`, {
      redirect: "manual",
      signal: AbortSignal.timeout(5_000),
    });
    if (check.status >= 300 && check.status < 400) return json({ enabled: true });
    // No Cloudflare, domínio inexistente não lança erro: volta como 530.
    if (check.status === 530) return json({ enabled: false, isDnsError: true });
    const body = (await check.json().catch(() => ({}))) as { error_code?: string; msg?: string };
    return json({
      enabled: false,
      providerDisabled:
        body.error_code === "validation_failed" ||
        String(body.msg ?? "").toLowerCase().includes("provider is not enabled"),
    });
  } catch (err) {
    const cause = err instanceof Error ? (err.cause as { code?: string } | undefined) : undefined;
    return json({ enabled: false, isDnsError: cause?.code === "ENOTFOUND" });
  }
}

async function route(request: Request, env: Env, deps: Dependencies): Promise<Response> {
  const { pathname } = new URL(request.url);
  const at = (method: string, path: string) => request.method === method && pathname === path;

  if (at("GET", "/auth/callback") || at("GET", "/auth/callback/")) return authCallbackPage();
  // databaseKey e aiKey só dizem se os segredos foram cadastrados, para achar esse erro sem precisar de login.
  if (at("GET", "/api/health")) return json({ ok: true, service: "neuroconecta-api", environment: env.APP_ENV, databaseKey: Boolean(env.SUPABASE_SERVICE_ROLE_KEY), aiKey: Boolean(env.GEMINI_API_KEY) });
  if (at("GET", "/api/auth/check-google-provider")) return checkGoogleProvider(request, env);

  if (pathname.startsWith("/api/")) {
    const actor = await authenticate(request, deps.verifier(env));
    if (at("POST", "/api/chat")) return handleChat(request, env, actor);
    if (pathname.startsWith("/api/dependents") && actor.status !== "adult") throw new ForbiddenError();
    const response =
      (await handleDependents(request, actor, () => deps.dependents(env))) ??
      (await handleLote1(request, env, actor, deps.records));
    return response ?? json({ error: "Rota não encontrada." }, 404);
  }
  return env.ASSETS ? env.ASSETS.fetch(request) : new Response("Não encontrado.", { status: 404 });
}

export async function handleRequest(request: Request, env: Env, deps = production): Promise<Response> {
  try {
    return await route(request, env, deps);
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message }, err.status);
    console.error(`Erro em ${request.method} ${new URL(request.url).pathname.split("/").slice(0, 4).join("/")}:`, err);
    return json({ error: "Não foi possível concluir. Nada foi salvo." }, 500);
  }
}

export default {
  fetch: (request: Request, env: Env) => handleRequest(request, env),
};
