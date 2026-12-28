// Build do site para o Cloudflare. Leva para o navegador o mesmo Supabase que o Worker usa
// (wrangler.jsonc) e se recusa a compilar a produção sem ele.
import { readFileSync } from "node:fs";
import ts from "typescript";
import { build } from "vite";

const PRODUCTION_BRANCH = "main";
const branch = process.env.WORKERS_CI_BRANCH; // definida pelo Cloudflare
const preview = !!branch && branch !== PRODUCTION_BRANCH;

const { config, error } = ts.parseConfigFileTextToJson("wrangler.jsonc", readFileSync("wrangler.jsonc", "utf-8"));
if (error) fail("wrangler.jsonc tem erro de sintaxe.");
const { SUPABASE_URL: url = "", SUPABASE_ANON_KEY: key = "" } = (preview ? config.previews : config).vars;

function fail(message) {
  console.error(`ERRO: ${message}`);
  process.exit(1);
}

if (url || !preview) {
  if (!/^https:\/\/[^/]+$/.test(url)) {
    fail("preencha SUPABASE_URL no wrangler.jsonc, no formato https://xxxx.supabase.co, sem barra no fim.");
  }
  if (!key || key === "PREENCHER") fail("preencha SUPABASE_ANON_KEY no wrangler.jsonc.");
  if (key.startsWith("sb_secret_") || jwtRole(key) === "service_role") {
    fail("SUPABASE_ANON_KEY recebeu a chave secreta. Troque pela pública (publishable ou anon) e gere outra secreta.");
  }
}

function jwtRole(token) {
  try {
    return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).role;
  } catch {
    return undefined;
  }
}

process.env.VITE_SUPABASE_URL = url || "https://supabase-nao-configurado.invalid";
process.env.VITE_SUPABASE_ANON_KEY = key || "nao-configurada";
await build();
console.log(`OK: site ${preview ? "de preview" : "de produção"} compilado${url ? ` para ${url}` : " sem Supabase"}.`);
