/** Variáveis e bindings do Worker. As públicas ficam no wrangler.jsonc; as secretas, só no painel. */
export interface Env {
  APP_ENV?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  /** Secret. Ignora o RLS: nunca pode chegar ao navegador nem ter prefixo VITE_. */
  SUPABASE_SERVICE_ROLE_KEY?: string;
  /** Secret. Sem ela o chat usa as respostas prontas. */
  GEMINI_API_KEY?: string;
  ASSETS?: { fetch(request: Request): Promise<Response> };
  CHAT_LIMITER?: RateLimiter;
  DIAGNOSTIC_LIMITER?: RateLimiter;
}

interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}
