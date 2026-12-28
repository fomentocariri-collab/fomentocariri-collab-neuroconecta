import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import type { Actor } from "../worker/auth";
import type { Env } from "../worker/env";
import { handleRequest, type Dependencies } from "../worker/index";
import type { DependentAccounts } from "../worker/dependents";
import { DuplicateError, subjectKey, type AuditEvent, type RecordStore } from "../worker/records";

let termApproved = true;
const actor = (id: string, role = "pcd"): Actor => ({ id, email: `${id}@x.com`, name: id, role, status: "adult", minorsAllowed: async () => termApproved });
const people: Record<string, Actor> = {
  ana: actor("ana"),
  escola: actor("escola", "cuidador_educador"),
  intruso: actor("intruso", "cuidador_educador"),
  filho: { ...actor("filho"), email: undefined, status: "dependent" },
  semidade: { ...actor("semidade"), status: "undeclared" },
  pausado: { ...actor("pausado"), status: "dependent_paused" },
};

let rows: { kind: string; id: string; subjectId: string; data: any }[] = [];
let auditLog: AuditEvent[] = [];
let auditDown = false;
beforeEach(() => {
  rows = [];
  auditLog = [];
  auditDown = false;
});

/** Mesmo contrato do banco: ver worker/records.ts e a migração registros_servidor.sql. */
const memory: RecordStore = {
  async get(kind, id) {
    return structuredClone(rows.find((r) => r.kind === kind && r.id === id)?.data ?? null);
  },
  async list(kind, subjectIds) {
    const keys = subjectIds.map(subjectKey);
    return structuredClone(rows.filter((r) => r.kind === kind && keys.includes(r.subjectId)).map((r) => r.data)).reverse();
  },
  async grantsTo(email) {
    return structuredClone(
      rows.filter((r) => r.kind === "share_grant" && r.data.grantedToId === subjectKey(email) && r.data.status === "active").map((r) => r.data)
    );
  },
  async insert(kind, id, subjectId, data) {
    if (rows.some((r) => r.kind === kind && r.id === id)) throw new DuplicateError();
    rows.push({ kind, id, subjectId: subjectKey(subjectId), data: structuredClone(data) });
  },
  async put(kind, id, subjectId, data) {
    rows = rows.filter((r) => !(r.kind === kind && r.id === id));
    rows.push({ kind, id, subjectId: subjectKey(subjectId), data: structuredClone(data) });
  },
  async remove(kind, id) {
    rows = rows.filter((r) => !(r.kind === kind && r.id === id));
  },
  async audit(event) {
    if (auditDown) throw new Error("auditoria fora do ar");
    auditLog.push(event);
  },
};

let logins: Record<string, string> = {};
let registerFails = false;
const accounts: DependentAccounts = {
  check: async () => {},
  createLogin: async (email, password) => (email === "usado@x.com" ? null : ((logins["novo"] = password), "novo")),
  register: async () => {
    if (registerFails) throw new Error("banco fora");
  },
  deleteLogin: async (id) => void delete logins[id],
  isMine: async (guardian) => guardian === "ana",
  setPassword: async (id, password) => void (logins[id] = password),
};

const deps: Dependencies = {
  dependents: () => accounts,
  records: () => memory,
  verifier: () => async (t) => {
    if (t === "fora-do-ar") throw new Error("rede");
    return people[t] ?? null;
  },
};

const send = (url: string, init?: RequestInit, env: Env = {}) =>
  handleRequest(new Request(`https://app.test${url}`, init), env, deps);

async function call(
  who: string | null,
  method: string,
  url: string,
  body?: unknown,
  extra: Record<string, string> = {},
  env: Env = {}
) {
  const init = {
    method,
    headers: { "Content-Type": "application/json", ...(who ? { Authorization: `Bearer ${who}` } : {}), ...extra },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
  const res = await send(url, init, env);
  return { status: res.status, body: (await res.json()) as any };
}

const diary = "/api/diary/entries?subjectId=ana@x.com";
const grantTo = (email: string, resourceType: string) => ({
  grantedToName: email,
  grantedToId: email,
  context: "escola_educador",
  resourceType,
});

test("sem token, com token inválido ou com x-actor-* forjado não entra", async () => {
  const forged = { "x-actor-id": "ana@x.com", "x-actor-role": "superadmin" };
  assert.equal((await call(null, "GET", diary, undefined, forged)).status, 401);
  assert.equal((await call("lixo", "GET", diary, undefined, forged)).status, 401);
  assert.equal((await call("intruso", "GET", diary, undefined, forged)).status, 403);
});

test("falha ao verificar a sessão responde 503, sem liberar", async () => {
  assert.equal((await call("fora-do-ar", "GET", diary)).status, 503);
});

test("diário: cada tipo só abre para a concessão correspondente, feita para aquela conta", async () => {
  for (const entryType of ["personal", "caregiver_observation", "school_note"]) {
    const r = await call("ana", "POST", "/api/diary/entries", {
      subjectId: "ana@x.com",
      entryType,
      date: "28/12",
      notes: entryType,
      authorId: "outro",
      authorRole: "superadmin",
    });
    assert.equal(r.status, 201);
    assert.equal(r.body.entry.authorId, "ana");
    assert.equal(r.body.entry.authorRole, "pcd");
  }
  assert.equal((await call("ana", "GET", diary)).body.entries.length, 3);
  assert.equal((await call("escola", "GET", diary)).status, 403);

  const g = await call("ana", "POST", "/api/share-grants", grantTo("Escola@x.com", "rotina_escolar"));
  assert.equal(g.status, 201);
  const seen = await call("escola", "GET", diary);
  assert.deepEqual(seen.body.entries.map((e: any) => e.entryType), ["school_note"]);
  assert.equal(seen.body.deniedPersonalEntriesCount, 0);
  assert.equal((await call("intruso", "GET", diary)).status, 403);

  // VIEW não permite escrever, e ninguém escreve no diário pessoal alheio.
  const note = { subjectId: "ana@x.com", date: "28/12", notes: "x" };
  assert.equal((await call("escola", "POST", "/api/diary/entries", { ...note, entryType: "school_note" })).status, 403);
  assert.equal((await call("escola", "POST", "/api/diary/entries", { ...note, entryType: "personal" })).status, 403);

  assert.equal((await call("intruso", "PATCH", `/api/share-grants/${g.body.grant.id}/revoke`)).status, 404);
  assert.equal((await call("ana", "PATCH", `/api/share-grants/${g.body.grant.id}/revoke`)).status, 200);
  assert.equal((await call("escola", "GET", diary)).status, 403);
});

test("concessão antiga sem destinatário não abre nada", async () => {
  const legacy = { id: "velha", subjectId: "ana@x.com", resourceType: "diario_pessoal", status: "active", permission: "VIEW" };
  await memory.insert("share_grant", "velha", "ana@x.com", legacy);
  assert.equal((await call("escola", "GET", diary)).status, 403);
});

test("ninguém concede acesso aos dados de outra pessoa nem lê ou altera os demais recursos dela", async () => {
  const forged = { ...grantTo("intruso@x.com", "diario_pessoal"), subjectId: "ana@x.com", grantedBy: "ana@x.com" };
  const r = await call("intruso", "POST", "/api/share-grants", forged);
  assert.equal(r.body.grant.subjectId, "intruso@x.com");
  assert.equal((await call("intruso", "GET", diary)).status, 403);

  const plan = (await call("ana", "GET", "/api/functional-plan/ana@x.com")).body.plan;
  await call("ana", "POST", "/api/diary/entries", { date: "28/12", notes: "x" });
  const id = (await call("ana", "GET", diary)).body.entries[0].id;
  const denied: [string, string, unknown?][] = [
    ["GET", "/api/share-grants?subjectId=ana@x.com"],
    ["GET", "/api/sensory/records?subjectId=ana@x.com"],
    ["GET", "/api/functional-plan/ana@x.com"],
    ["PUT", "/api/functional-plan/ana@x.com", plan],
    ["GET", "/api/pei/versions/ana@x.com"],
    ["GET", "/api/school-family-comm/ana@x.com"],
  ];
  for (const [method, url, body] of denied) {
    assert.equal((await call("intruso", method, url, body)).status, 403, `${method} ${url}`);
  }
  assert.equal((await call("intruso", "DELETE", `/api/diary/entries/${id}`)).status, 404);
  assert.equal((await call("ana", "PUT", "/api/functional-plan/ana@x.com", plan)).status, 200);
});

test("entrada inválida é recusada", async () => {
  assert.equal((await call("ana", "POST", "/api/share-grants", { grantedToName: "x" })).status, 400);
  assert.equal((await send("/api/diary/entries", { method: "POST", headers: { Authorization: "Bearer ana" }, body: "{" })).status, 400);
  assert.equal((await call("ana", "POST", "/api/diary/entries", { date: "x", notes: "a".repeat(600_000) })).status, 413);
  assert.equal((await call("ana", "GET", "/api/functional-plan/%E0%A4%A")).status, 400);
  assert.equal((await call("ana", "GET", "/api/nao-existe")).status, 404);
  assert.equal(rows.length, 0);
});

test("sem auditoria, nada é lido nem gravado", async () => {
  auditDown = true;
  assert.equal((await call("ana", "GET", diary)).status, 500);
  assert.equal((await call("ana", "POST", "/api/diary/entries", { date: "28/12" })).status, 500);
  assert.equal(rows.length, 0);
});

test("auditoria registra a conta verificada", async () => {
  await call("ana", "POST", "/api/share-grants", grantTo("escola@x.com", "rotina_escolar"));
  await call("escola", "GET", diary);
  assert.ok(auditLog.some((l) => l.actor_id === "escola" && l.action === "READ_DIARY_ENTRIES" && l.subject_id === "ana@x.com"));
});

test("id repetido não sobrescreve o registro de outra pessoa", async () => {
  await call("ana", "POST", "/api/diary/entries", { id: "e1", date: "28/12", notes: "da ana" });
  const other = await call("intruso", "POST", "/api/diary/entries", { id: "e1", date: "28/12", notes: "outro" });
  assert.equal(other.status, 201);
  assert.notEqual(other.body.entry.id, "e1");
  assert.equal((await call("ana", "GET", diary)).body.entries[0].notes, "da ana");
});

test("chat exige login, respeita o limite e não envia nome nem diagnóstico ao Gemini", async () => {
  const body = {
    messages: Array.from({ length: 50 }, (_, i) => ({ role: "user", content: `mensagem ${i}` })),
    userContext: { preferredName: "Fulana", diagnosisStatus: "laudo_formal" },
  };
  assert.equal((await call(null, "POST", "/api/chat", body)).status, 401);

  const env: Env = { GEMINI_API_KEY: "chave" };
  const sent: string[] = [];
  const fake = mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    sent.push(`${url} ${init.body}`);
    if (sent.length === 1) return new Response("{}", { status: 503 });
    return Response.json({ candidates: [{ content: { parts: [{ text: "pensando", thought: true }, { text: "Olá!" }] } }] });
  });
  const ok = await call("ana", "POST", "/api/chat", body, {}, env);
  fake.mock.restore();
  assert.deepEqual(ok.body, { reply: "Olá!", source: "ai" });
  assert.equal(sent.length, 2);
  assert.doesNotMatch(sent.join(), /Fulana|laudo_formal|chave|mensagem 29\b/);
  assert.match(sent[1], /mensagem 30\b/);

  const limited: Env = { CHAT_LIMITER: { limit: async () => ({ success: false }) } };
  assert.equal((await call("ana", "POST", "/api/chat", body, {}, limited)).status, 429);
  const ready = await call("ana", "POST", "/api/chat", body);
  assert.match(ready.body.reply, /NeuroConecta/);
  assert.equal(ready.body.source, "ready");
  assert.equal(ready.body.reason, "no_key");
});

test("chat insiste em falha passageira e informa o motivo sem expor o erro do Google", async () => {
  const body = { messages: [{ role: "user", content: "oi" }] };
  const env: Env = { GEMINI_API_KEY: "chave" };
  const failure = (status: number, message = "detalhe-interno") => () => Response.json({ error: { status: "X", message } }, { status });
  const answer = (text: string) => () => Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }] });
  const run = async (reply: (n: number) => Response) => {
    let calls = 0;
    const fake = mock.method(globalThis, "fetch", async () => reply(++calls));
    const res = await call("ana", "POST", "/api/chat", body, {}, env);
    fake.mock.restore();
    assert.doesNotMatch(JSON.stringify(res.body), /detalhe-interno|chave/);
    return { calls, source: res.body.source, reason: res.body.reason };
  };

  // Os três sobrecarregados, e o primeiro volta na segunda rodada.
  assert.deepEqual(await run((n) => (n <= 3 ? failure(503)() : answer("Olá!")())), { calls: 4, source: "ai", reason: undefined });
  assert.deepEqual(await run(failure(503)), { calls: 6, source: "ready", reason: "overload" });
  // Cota esgotada não volta em um segundo: passa para o próximo modelo e não insiste.
  assert.deepEqual(await run(failure(429)), { calls: 3, source: "ready", reason: "limit" });
  assert.deepEqual(await run(answer("")), { calls: 3, source: "ready", reason: "empty" });
  // Modelo lento (tempo esgotado): segue para o próximo.
  const slow = () => { throw new DOMException("aborted", "TimeoutError"); };
  assert.deepEqual(await run((n) => (n === 1 ? slow() : answer("Olá!")())), { calls: 2, source: "ai", reason: undefined });
  assert.deepEqual(await run(slow), { calls: 3, source: "ready", reason: "timeout" });
  // Chave ou região recusada vale para todos os modelos.
  assert.deepEqual(await run(failure(400, "User location is not supported for the API use.")), { calls: 1, source: "ready", reason: "location" });
  assert.deepEqual(await run(failure(400, "API key not valid.")), { calls: 1, source: "ready", reason: "key" });
});

test("sem Supabase configurado, a API responde 503 e o diagnóstico avisa", async () => {
  const init = { headers: { Authorization: "Bearer x" } };
  assert.equal((await handleRequest(new Request("https://app.test/api/diary/entries", init), {})).status, 503);
  assert.equal((await call(null, "GET", "/api/auth/check-google-provider")).body.enabled, false);
});

test("página de callback só envia o código para a própria origem", async () => {
  const res = await send("/auth/callback?code=abc");
  const html = await res.text();
  assert.match(html, /postMessage\(\{[^}]+\}, location\.origin\)/);
  assert.match(res.headers.get("content-security-policy") ?? "", /default-src 'none'/);
});

const newChild = { name: "Filho", email: "Filho@x.com", birthDate: "2016-03-01", password: "senha12345", relationship: "mae", termVersion: "1.0", declared: true };

test("conta sem idade declarada ou pausada não usa a API", async () => {
  for (const who of ["semidade", "pausado"]) assert.equal((await call(who, "GET", "/api/diary/entries")).status, 403);
});

test("dependente: usa o próprio diário, sem IA, sem compartilhar e sem criar contas", async () => {
  assert.equal((await call("filho", "POST", "/api/diary/entries", { date: "x", notes: "x" })).status, 201);
  assert.equal(rows[0].subjectId, "filho");
  assert.equal((await call("filho", "POST", "/api/share-grants", grantTo("escola@x.com", "diario_pessoal"))).status, 403);
  assert.equal((await call("filho", "POST", "/api/dependents", newChild)).status, 403);
  const fetched = mock.method(globalThis, "fetch", async () => new Response("{}"));
  const chat = await call("filho", "POST", "/api/chat", { messages: [{ role: "user", content: "oi" }] }, {}, { GEMINI_API_KEY: "k" });
  assert.equal(chat.status, 403);
  assert.equal(fetched.mock.callCount(), 0);
  fetched.mock.restore();
});

test("criar dependente exige declaração, e sem consentimento registrado o login é desfeito", async () => {
  logins = {};
  assert.equal((await call("ana", "POST", "/api/dependents", { ...newChild, declared: false })).status, 400);
  assert.equal((await call("ana", "POST", "/api/dependents", { ...newChild, password: "curta1" })).status, 400);
  assert.equal((await call("ana", "POST", "/api/dependents", { ...newChild, email: "usado@x.com" })).status, 409);
  assert.deepEqual(logins, {});
  registerFails = true;
  assert.equal((await call("ana", "POST", "/api/dependents", newChild)).status, 500);
  assert.deepEqual(logins, {});
  registerFails = false;
  assert.equal((await call("ana", "POST", "/api/dependents", newChild)).status, 201);
});

test("só o responsável troca a senha do dependente", async () => {
  const path = "/api/dependents/00000000-0000-0000-0000-000000000001/password";
  assert.equal((await call("intruso", "POST", path, { password: "outra12345" })).status, 404);
  assert.equal((await call("ana", "POST", path, { password: "outra12345" })).status, 200);
});

const channelTo = (schoolEmail: string, extra = {}) => ({
  personName: "Bia", about: "minor", authorized: true, schoolName: "Escola", schoolEmail, ...extra,
});
const recado = (subjectId: string, content: string) => ({
  subjectId, authorContext: "escola", type: "ROUTINE_UPDATE", title: "Recado", content, date: "28/12", time: "10:00",
});

test("recado: chega à escola, volta à família e ninguém mais lê", async () => {
  const id = (await call("ana", "POST", "/api/school-channels", channelTo("Escola@x.com"))).body.channel.id;
  const other = (await call("ana", "POST", "/api/school-channels", channelTo("intruso@x.com", { personName: "Leo" }))).body.channel.id;
  const url = `/api/school-family-comm/${id}`;

  const sent = await call("ana", "POST", "/api/school-family-comm", recado(id, "dormiu pouco"));
  assert.equal(sent.body.message.authorContext, "familia", "o lado de quem escreve vem do canal");
  let [channel] = (await call("escola", "GET", "/api/school-channels")).body.channels;
  assert.deepEqual([channel.personName, channel.unread, channel.mine, channel.schoolEmail], ["Bia", 1, false, undefined]);
  assert.equal((await call("escola", "GET", url)).body.messages[0].content, "dormiu pouco");
  await call("escola", "PATCH", `/api/school-channels/${id}/read`);
  assert.equal((await call("ana", "GET", url)).body.messages[0].readByOtherContext, true);

  assert.equal((await call("escola", "POST", "/api/school-family-comm", recado(id, "usou o fone"))).body.message.authorContext, "escola");
  channel = (await call("ana", "GET", "/api/school-channels")).body.channels.find((c: any) => c.id === id);
  assert.equal(channel.unread, 1);

  // A escola de um filho não vê a conversa do outro, nem o restante da conta da família.
  for (const [method, path, body] of [
    ["GET", url], ["PATCH", `/api/school-channels/${id}/read`], ["POST", "/api/school-family-comm", recado(id, "x")],
  ] as [string, string, unknown?][]) {
    assert.equal((await call("intruso", method, path, body)).status, 403, `${method} ${path}`);
  }
  assert.deepEqual((await call("intruso", "GET", "/api/school-channels")).body.channels.map((c: any) => c.id), [other]);
  for (const path of [diary, "/api/pei/versions/ana@x.com", "/api/functional-plan/ana@x.com", "/api/school-family-comm/ana@x.com"]) {
    assert.equal((await call("escola", "GET", path)).status, 403, path);
  }

  assert.equal((await call("escola", "PATCH", `/api/share-grants/${id}/revoke`)).status, 200);
  assert.equal((await call("escola", "GET", url)).status, 403);
  assert.equal((await call("ana", "POST", "/api/school-family-comm", recado(id, "x"))).status, 403);
  assert.equal((await call("ana", "GET", url)).body.messages.length, 2, "a família continua com o histórico");
});

test("conversa sobre menor exige responsável e termo aprovado; escola e criança não abrem", async () => {
  const open = (who: string, extra = {}) => call(who, "POST", "/api/school-channels", channelTo("escola@x.com", extra));
  assert.equal((await open("ana", { authorized: false })).status, 400);
  assert.equal((await open("escola", { schoolEmail: "ana@x.com" })).status, 403);
  assert.equal((await open("filho")).status, 403);
  assert.equal((await open("ana", { schoolEmail: "ana@x.com" })).status, 400);
  termApproved = false;
  assert.equal((await open("ana")).status, 403);
  assert.equal((await call("ana", "POST", "/api/share-grants", { ...grantTo("escola@x.com", "rotina_escolar"), about: "minor", authorized: true })).status, 403);
  assert.equal((await open("ana", { about: "self", authorized: false })).status, 201);
  termApproved = true;
  const { channel } = (await open("ana")).body;
  assert.equal(channel.authorization.statement, "responsavel_legal_autoriza");
});

test("compartilhado comigo: mostra só o que está ativo, e estratégias de comunicação abrem só essa parte", async () => {
  const plan = (await call("ana", "GET", "/api/functional-plan/ana@x.com")).body.plan;
  await call("ana", "PUT", "/api/functional-plan/ana@x.com", { ...plan, communicationPreferences: ["por escrito"], whatToAvoid: ["gritos"] });
  const g = (await call("ana", "POST", "/api/share-grants", grantTo("escola@x.com", "estrategias_comunicacao"))).body.grant;
  assert.deepEqual((await call("escola", "GET", "/api/shared-with-me")).body.grants.map((x: any) => x.id), [g.id]);
  assert.deepEqual((await call("intruso", "GET", "/api/shared-with-me")).body.grants, []);
  const seen = (await call("escola", "GET", "/api/functional-plan/ana@x.com")).body.plan;
  assert.deepEqual([seen.communicationPreferences, seen.whatToAvoid], [["por escrito"], []]);
  await call("ana", "PATCH", `/api/share-grants/${g.id}/revoke`);
  assert.deepEqual((await call("escola", "GET", "/api/shared-with-me")).body.grants, []);
  assert.equal((await call("escola", "GET", "/api/functional-plan/ana@x.com")).status, 403);
});
