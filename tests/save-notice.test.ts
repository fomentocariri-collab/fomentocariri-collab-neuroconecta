import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";

// lib/supabase depende do Vite; aqui só a sessão importa.
registerHooks({
  load: (url, context, next) =>
    /\/src\/lib\/supabase\.ts/.test(url)
      ? { format: "module", shortCircuit: true, source: "export const supabase = { auth: {} };" }
      : next(url, context),
});

const store = new Map<string, string>();
const local = {
  get length() {
    return store.size;
  },
  key: (i: number) => [...store.keys()][i] ?? null,
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};
const target = new EventTarget();
Object.assign(globalThis, { localStorage: local, window: Object.assign(target, { localStorage: local }) });

const { supabase } = await import("../src/lib/supabase");
const { Lote1Api } = await import("../src/services/lote1Client");
const { onSaveNotice } = await import("../src/utils/saveNotice");

const notices: { kind: string; message: string }[] = [];
onSaveNotice((n) => notices.push(n));
const profile = { email: "ana@x.com", preferredName: "Ana", userRole: "pcd" } as any;
const entry = { id: "log-1", subjectId: "ana@x.com", entryType: "personal", notes: "oi" } as any;
const login = (on: boolean) => {
  supabase.auth.getSession = (async () => ({ data: { session: on ? { access_token: "t" } : null }, error: null })) as any;
};
const reply = (status: number, body: unknown) => {
  globalThis.fetch = (async () => new Response(JSON.stringify(body), { status })) as any;
};

beforeEach(() => {
  store.clear();
  notices.length = 0;
  login(true);
});

test("servidor recusa: avisa, repassa o erro e não finge que salvou no aparelho", async () => {
  reply(500, { error: "Banco fora do ar." });
  await assert.rejects(Lote1Api.createDiaryEntry(entry, profile), /Banco fora do ar/);
  assert.equal(notices.length, 1);
  assert.equal(notices[0].kind, "error");
  assert.match(notices[0].message, /diário: não foi salvo\. Banco fora do ar\./);
  assert.equal(store.has("neuroconecta_diary_ana@x.com"), false);
});

test("sem conexão: avisa em português", async () => {
  globalThis.fetch = (async () => {
    throw new TypeError("Failed to fetch");
  }) as any;
  await assert.rejects(Lote1Api.createSensoryRecord({ subjectId: "ana@x.com" } as any, profile), /Sem conexão/);
  assert.equal(notices.length, 1);
});

test("gravação confirmada não gera aviso", async () => {
  reply(201, { entry });
  assert.equal((await Lote1Api.createDiaryEntry(entry, profile)).id, "log-1");
  assert.equal(notices.length, 0);
});

test("sem login continua gravando só no aparelho, sem aviso de erro", async () => {
  login(false);
  await Lote1Api.createDiaryEntry(entry, profile);
  assert.equal(JSON.parse(store.get("neuroconecta_diary_ana@x.com")!).length, 1);
  assert.equal(notices.length, 0);
});

test("leitura que falha mostra a cópia com aviso; sem permissão não avisa", async () => {
  store.set("neuroconecta_diary_ana@x.com", JSON.stringify([entry]));
  reply(500, {});
  assert.equal((await Lote1Api.getDiaryEntries("ana@x.com", profile)).entries.length, 1);
  assert.equal(notices[0].kind, "stale");
  notices.length = 0;
  reply(403, {});
  await Lote1Api.getPeiVersions("outra", profile);
  assert.equal(notices.length, 0);
});

test("plano de apoio não vira modelo em branco quando a leitura falha", async () => {
  reply(500, {});
  await assert.rejects(Lote1Api.getFunctionalPlan("ana@x.com", profile), /Não foi possível ler/);
});
