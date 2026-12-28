import { z } from "zod";
import type { Actor } from "./auth";
import { getFallbackAssistantReply, normalizeSupportContext } from "./chatFallback";
import { SYSTEM_INSTRUCTION } from "./chatInstruction";
import type { Env } from "./env";
import { HttpError, json, readJson } from "./http";

/** Campos além destes (nome, diagnóstico etc.) são descartados antes de chegar à IA. */
export const chatBody = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(12_000) }))
    .min(1)
    .max(1_000)
    .transform((all) => all.slice(-20)),
  interactionRole: z.string().max(60).optional(),
});

/** Cada modelo tem cota própria no Google; o plano grátis dá bem mais mensagens por dia aos "lite". */
const MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
/** Um modelo lento não pode segurar a conversa: passa logo para o próximo. */
const ATTEMPT_MS = 12_000;
const TOTAL_MS = 35_000;
const RETRY_WAIT_MS = 1_000;

/** Por que a IA não respondeu. Vai para o app, então nunca leva o texto do erro nem a chave. */
export type AiFailure = "no_key" | "key" | "location" | "limit" | "overload" | "timeout" | "empty" | "error";

class GeminiError extends Error {
  constructor(readonly reason: AiFailure, detail: string) {
    super(detail);
  }
}

/** Nestes casos os outros modelos falhariam igual. */
const SAME_FOR_ALL: AiFailure[] = ["key", "location"];
/** Nestes casos vale tentar de novo depois de uma pausa. */
const TRANSIENT: AiFailure[] = ["overload"];

async function failureFrom(res: Response): Promise<GeminiError> {
  const { error } = (await res.json().catch(() => ({}))) as { error?: { status?: string; message?: string } };
  const message = error?.message ?? "";
  let reason: AiFailure = "error";
  if (/location is not supported/i.test(message)) reason = "location";
  else if (res.status === 401 || res.status === 403 || /api key/i.test(message)) reason = "key";
  else if (res.status === 429) reason = "limit";
  else if (res.status >= 500) reason = "overload";
  return new GeminiError(reason, `HTTP ${res.status} ${error?.status ?? ""}`.trim());
}

async function askGemini(apiKey: string, model: string, prompt: string, timeoutMs: number): Promise<string> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      // "low" responde mais rápido; é aceito pelos três modelos.
      generationConfig: { thinkingConfig: { thinkingLevel: "low" } },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw await failureFrom(res);
  const data = (await res.json()) as {
    candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
    promptFeedback?: { blockReason?: string };
  };
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const reply = parts.filter((p) => !p.thought).map((p) => p.text ?? "").join("");
  if (reply.trim()) return reply;
  const why = data.promptFeedback?.blockReason ?? data.candidates?.[0]?.finishReason ?? "sem motivo";
  throw new GeminiError("empty", `resposta vazia (${why})`);
}

/** Tenta cada modelo e, se algum estava sobrecarregado, faz mais uma rodada só com esses. */
async function askAnyModel(apiKey: string, prompt: string): Promise<{ reply: string } | { reason: AiFailure }> {
  const deadline = Date.now() + TOTAL_MS;
  let models = MODELS;
  let reason: AiFailure = "error";
  for (let round = 0; round < 2 && models.length; round++) {
    if (round > 0) await new Promise((done) => setTimeout(done, RETRY_WAIT_MS + Math.random() * 500));
    const retry: string[] = [];
    for (const model of models) {
      const left = deadline - Date.now();
      if (left < 1_000) return { reason };
      try {
        return { reply: await askGemini(apiKey, model, prompt, Math.min(ATTEMPT_MS, left)) };
      } catch (err) {
        reason = err instanceof GeminiError ? err.reason : (err as Error)?.name === "TimeoutError" ? "timeout" : "error";
        console.warn(`Tentativa com modelo ${model} falhou [${reason}]:`, err instanceof Error ? err.message : err);
        if (SAME_FOR_ALL.includes(reason)) return { reason };
        if (TRANSIENT.includes(reason)) retry.push(model);
      }
    }
    models = retry;
  }
  return { reason };
}

export async function handleChat(request: Request, env: Env, actor: Actor): Promise<Response> {
  // A IA é um serviço externo, e o Google não permite o uso por menores de 18 anos.
  if (actor.status !== "adult") throw new HttpError(403, "A assistente de IA não funciona em contas de crianças e adolescentes.");
  if (env.CHAT_LIMITER && !(await env.CHAT_LIMITER.limit({ key: actor.id })).success) {
    throw new HttpError(429, "Muitas mensagens em pouco tempo. Aguarde um minuto.");
  }
  const parsed = chatBody.safeParse(await readJson(request));
  if (!parsed.success) throw new HttpError(400, "Mensagem inválida ou longa demais.");

  const { messages, interactionRole } = parsed.data;
  const context = normalizeSupportContext(interactionRole);

  let reason: AiFailure = "no_key";
  if (env.GEMINI_API_KEY) {
    // O app não envia nome nem diagnóstico ao Gemini: só o contexto de apoio e a conversa.
    // As mensagens montadas no aparelho, que citam o nome, ficam fora (src/lib/chatHistory.ts).
    const history = messages
      .map((m) => `${m.role === "user" ? "Usuário" : "NeuroConecta"}: ${m.content}`)
      .join("\n\n");
    const prompt = `[CONTEXTO DO APOIO SELECIONADO: ${context.toUpperCase()}]\n\n${history}\n\nNeuroConecta:`;
    const result = await askAnyModel(env.GEMINI_API_KEY, prompt);
    if ("reply" in result) return json({ reply: result.reply, source: "ai" });
    reason = result.reason;
  }
  if (!env.GEMINI_API_KEY) console.warn("GEMINI_API_KEY ausente: o chat está usando só respostas prontas.");
  const lastUserMessage = messages.filter((m) => m.role === "user").at(-1)?.content ?? "";
  return json({ reply: getFallbackAssistantReply(lastUserMessage, context), source: "ready", reason });
}
