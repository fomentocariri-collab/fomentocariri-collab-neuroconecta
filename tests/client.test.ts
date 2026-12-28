import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { handOffToOpener, readAuthCallback } from "../src/utils/authCallback";
import { clearAuthTokens, purgeDeviceData } from "../src/utils/deviceData";

class FakeStorage {
  constructor(private map: Map<string, string>) {}
  get length() {
    return this.map.size;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}
const storage = (...keys: string[]) => {
  const map = new Map(keys.map((k) => [k, "x"]));
  return { map, store: new FakeStorage(map) as unknown as Storage };
};

test("mensagem de outra origem é ignorada", () => {
  const data = { type: "SUPABASE_AUTH_CALLBACK", code: "abc" };
  assert.equal(readAuthCallback({ origin: "https://mal.example", data }, "https://app"), null);
  assert.deepEqual(readAuthCallback({ origin: "https://app", data }, "https://app"), { code: "abc" });
  assert.equal(readAuthCallback({ origin: "https://app", data: { ...data, code: undefined, hash: "#access_token=x" } }, "https://app"), null);
});

test("sair apagando remove todo registro do app, inclusive chaves novas", () => {
  const { map, store } = storage(
    "neuroconecta_diary_ana@x.com",
    "neuroconecta_psychology_process_1",
    "neuroconecta_chave_futura",
    "nc_draft_mt_1_2",
    "neuroconecta_sidebar_collapsed",
    "de_outro_site"
  );
  purgeDeviceData([store]);
  assert.deepEqual([...map.keys()], ["neuroconecta_sidebar_collapsed", "de_outro_site"]);
});

test("sair remove o token do Supabase", () => {
  const { map, store } = storage("sb-abc-auth-token", "sb-abc-auth-token-code-verifier", "neuroconecta_x");
  clearAuthTokens(store);
  assert.deepEqual([...map.keys()], ["neuroconecta_x"]);
});

test("popup que cai na página inicial entrega o login ao app só se for a mesma origem", () => {
  const sent: unknown[] = [];
  let closed = false;
  const popup = (opener: unknown) =>
    ({ opener, location: { origin: "https://app" }, close: () => { closed = true; } }) as unknown as Window;
  const result = { code: "abc", error: null };
  const postMessage = (...args: unknown[]) => sent.push(args);

  assert.equal(handOffToOpener(popup(null), result), false);
  const other = { closed: false, postMessage, get location(): never { throw new Error("SecurityError"); } };
  assert.equal(handOffToOpener(popup(other), result), false);
  assert.equal(closed, false);

  assert.equal(handOffToOpener(popup({ closed: false, postMessage, location: { origin: "https://app" } }), result), true);
  assert.deepEqual(sent, [[{ type: "SUPABASE_AUTH_CALLBACK", ...result }, "https://app"]]);
  assert.equal(closed, true);
});

test("o endereço da Vercel leva ao site oficial", () => {
  const { redirects } = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  // Na Vercel, "/:path*" não inclui a página inicial ("/"); "/(.*)" inclui.
  assert.equal(redirects[0].source, "/(.*)");
  assert.equal(redirects[0].destination, "https://fomentocariri-collab-neuroconecta.fomentocariri.workers.dev/$1");
});
