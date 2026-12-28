import { z } from "zod";

/** Campos além destes (nome, diagnóstico etc.) são descartados antes de chegar à IA. */
export const chatBody = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(12_000) }))
    .min(1)
    .max(1_000)
    .transform((all) => all.slice(-20)),
  interactionRole: z.string().max(60).optional(),
});
