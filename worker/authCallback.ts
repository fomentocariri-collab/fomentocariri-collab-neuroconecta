const STYLE = `
body{font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;background:#090d16;color:#f1f5f9;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:1.25rem;box-sizing:border-box}
.card{background:#0f172a;border:1px solid #1e293b;border-radius:1.25rem;padding:2.25rem 2rem;max-width:440px;width:100%;text-align:center}
h2{font-size:1.15rem;margin:0 0 .5rem;color:#fff}
p{font-size:.875rem;color:#94a3b8;margin:0;line-height:1.5}`;

/**
 * Retorno do login Google. A janela do app e esta página têm a mesma origem
 * (redirectTo = location.origin + /auth/callback), então a mensagem só vai para ela.
 * Se quem abriu esta janela foi outro site, o login termina aqui mesmo.
 */
export function authCallbackPage(): Response {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>NeuroConecta — Autenticação Google</title><style nonce="${nonce}">${STYLE}</style></head>
<body><div class="card"><h2 id="title">Conectando ao NeuroConecta...</h2>
<p id="desc">Validando sua sessão do Google. Esta janela fechará automaticamente.</p></div>
<script nonce="${nonce}">
(function () {
  var params = new URLSearchParams(location.search);
  var code = params.get("code");
  var error = params.get("error_description") || params.get("error");
  history.replaceState(null, "", location.pathname);
  if (error) {
    document.getElementById("title").textContent = "Não foi possível entrar";
    document.getElementById("desc").textContent = error;
  }
  var sameSite = false;
  try { sameSite = !!window.opener && !window.opener.closed && window.opener.location.origin === location.origin; } catch (e) {}
  if (sameSite) {
    window.opener.postMessage({ type: "SUPABASE_AUTH_CALLBACK", code: code, error: error }, location.origin);
    if (!error) setTimeout(function () { window.close(); }, 800);
  } else if (code) {
    location.replace("/?code=" + encodeURIComponent(code));
  }
})();
</script></body></html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
