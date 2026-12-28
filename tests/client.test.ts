import assert from "node:assert/strict";
import { test } from "node:test";
import { readAuthCallback } from "../src/utils/authCallback";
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
