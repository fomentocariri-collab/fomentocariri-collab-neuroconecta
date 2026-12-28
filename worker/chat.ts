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

const MODELS = ["gemini-3.8-flash", "gemini-flash-latest", "gemini-3.1-flash-lite"];

async function askGemini(apiKey: string, model: string, prompt: string): Promise<string> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.7 },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  };
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  return parts.filter((p) => !p.thought).map((p) => p.text ?? "").join("");
}

export async function handleChat(request: Request, env: Env, actor: Actor): Promise<Response> {
  if (env.CHAT_LIMITER && !(await env.CHAT_LIMITER.limit({ key: actor.id })).success) {
    throw new HttpError(429, "Muitas mensagens em pouco tempo. Aguarde um minuto.");
  }
  const parsed = chatBody.safeParse(await readJson(request));
  if (!parsed.success) throw new HttpError(400, "Mensagem inválida ou longa demais.");

  const { messages, interactionRole } = parsed.data;
  const context = normalizeSupportContext(interactionRole);

  if (env.GEMINI_API_KEY) {
    // Nome e diagnóstico não são enviados ao Gemini: só o contexto de apoio e a conversa.
    const history = messages
      .map((m) => `${m.role === "user" ? "Usuário" : "NeuroConecta"}: ${m.content}`)
      .join("\n\n");
    const prompt = `[CONTEXTO DO APOIO SELECIONADO: ${context.toUpperCase()}]\n\n${history}\n\nNeuroConecta:`;
    for (const model of MODELS) {
      try {
        const reply = await askGemini(env.GEMINI_API_KEY, model, prompt);
        if (reply.trim()) return json({ reply, source: "ai" });
        console.warn(`Modelo ${model} devolveu resposta vazia.`);
      } catch (err) {
        console.warn(`Tentativa com modelo ${model} falhou:`, err instanceof Error ? err.message : err);
      }
    }
  }
  if (!env.GEMINI_API_KEY) console.warn("GEMINI_API_KEY ausente: o chat está usando só respostas prontas.");
  const lastUserMessage = messages.filter((m) => m.role === "user").at(-1)?.content ?? "";
  return json({ reply: getFallbackAssistantReply(lastUserMessage, context), source: "ready" });
}
