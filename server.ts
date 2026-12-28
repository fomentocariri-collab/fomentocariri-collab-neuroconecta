/**
 * Servidor de desenvolvimento (npm run dev, usado também pelo AI Studio).
 * A API é a mesma do Cloudflare: cada pedido é entregue ao Worker. Não use em produção.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { Readable } from "node:stream";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import type { Env } from "./worker/env";
import { handleRequest } from "./worker/index";

dotenv.config();

const PORT = 3000;
const env: Env = {
  APP_ENV: "development",
  SUPABASE_URL: process.env.VITE_SUPABASE_URL,
  SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
};

async function toWorker(req: IncomingMessage, res: ServerResponse) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const request = new Request(`http://localhost:${PORT}${req.url}`, {
    method: req.method,
    headers,
    ...(hasBody ? { body: Readable.toWeb(req) as ReadableStream, duplex: "half" } : {}),
  } as RequestInit);
  const response = await handleRequest(request, env);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

const vite = await createViteServer({ server: { middlewareMode: true }, appType: "spa" });

createServer((req, res) => {
  if (/^\/(api|auth\/callback)(\/|\?|$)/.test(req.url ?? "")) {
    toWorker(req, res).catch((err) => {
      console.error(err);
      res.writeHead(500).end();
    });
  } else {
    vite.middlewares(req, res);
  }
}).listen(PORT, "0.0.0.0", () => console.log(`NeuroConecta em http://localhost:${PORT}`));
