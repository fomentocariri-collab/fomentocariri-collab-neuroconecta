import type { z } from "zod";

/** Erro que pode ser mostrado a quem chamou. Qualquer outro vira 500 genérico. */
export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export class ForbiddenError extends HttpError {
  constructor(message = "Você não tem autorização para acessar estes dados.") {
    super(403, message);
  }
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

const MAX_BODY_BYTES = 512 * 1024;

export async function readJson(request: Request): Promise<unknown> {
  const tooLarge = () => new HttpError(413, "Dados muito extensos.");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) throw tooLarge();
  const raw = await request.arrayBuffer();
  if (raw.byteLength > MAX_BODY_BYTES) throw tooLarge();
  try {
    return JSON.parse(new TextDecoder().decode(raw));
  } catch {
    throw new HttpError(400, "Dados inválidos.");
  }
}

export function parse<S extends z.ZodType>(schema: S, body: unknown): z.output<S> {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const fields = [...new Set(result.error.issues.map((i) => i.path.join(".") || "corpo"))];
  throw new HttpError(400, `Dados inválidos: ${fields.join(", ")}.`);
}
