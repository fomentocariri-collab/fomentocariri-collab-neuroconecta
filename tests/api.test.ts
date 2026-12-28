import assert from "node:assert/strict";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import express from "express";
import { AuthUnavailableError, requireAuth, type Actor } from "../server/auth";
import { authCallbackPage } from "../server/authCallback";
import { chatBody } from "../server/chat";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nc-lote1-"));
process.env.LOTE1_STORAGE_DIR = dir;

const actor = (id: string, declaredRole = "pcd"): Actor => ({ id, email: `${id}@x.com`, name: id, declaredRole });
const people: Record<string, Actor> = {
  ana: actor("ana"),
  escola: actor("escola", "cuidador_educador"),
  intruso: actor("intruso", "cuidador_educador"),
};

let base = "";
let close = () => {};
before(async () => {
  const { lote1Router } = await import("../server/lote1Routes");
  const app = express();
  app.use(express.json());
  app.get("/auth/callback", authCallbackPage);
  const verify = async (t: string) => {
    if (t === "fora-do-ar") throw new AuthUnavailableError("rede");
    return people[t] ?? null;
  };
  app.use("/api", requireAuth(verify), lote1Router());
  const server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = () => server.close();
});
after(() => {
  close();
  fs.rmSync(dir, { recursive: true });
});

async function call(who: string | null, method: string, url: string, body?: unknown, extra: Record<string, string> = {}) {
  const res = await fetch(base + url, {
    method,
    headers: { "Content-Type": "application/json", ...(who ? { Authorization: `Bearer ${who}` } : {}), ...extra },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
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
  const file = path.join(dir, "share_grants.json");
  const saved = fs.readFileSync(file, "utf-8");
  const legacy = { id: "velha", subjectId: "ana@x.com", resourceType: "diario_pessoal", status: "active", permission: "VIEW" };
  fs.writeFileSync(file, JSON.stringify([legacy]));
  assert.equal((await call("escola", "GET", diary)).status, 403);
  fs.writeFileSync(file, saved);
});

test("ninguém concede acesso aos dados de outra pessoa nem lê ou altera os demais recursos dela", async () => {
  const forged = { ...grantTo("intruso@x.com", "diario_pessoal"), subjectId: "ana@x.com", grantedBy: "ana@x.com" };
  const r = await call("intruso", "POST", "/api/share-grants", forged);
  assert.equal(r.body.grant.subjectId, "intruso@x.com");
  assert.equal((await call("intruso", "GET", diary)).status, 403);

  const plan = (await call("ana", "GET", "/api/functional-plan/ana@x.com")).body.plan;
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

test("entrada inválida é recusada e arquivo corrompido não é sobrescrito", async () => {
  assert.equal((await call("ana", "POST", "/api/share-grants", { grantedToName: "x" })).status, 400);
  const file = path.join(dir, "sensory_records.json");
  fs.writeFileSync(file, "{quebrado");
  const rec = { date: "28/12", time: "10:00", energyLevel: 3, sensoryOverloadLevel: 2 };
  assert.equal((await call("ana", "POST", "/api/sensory/records", rec)).status, 500);
  assert.equal(fs.readFileSync(file, "utf-8"), "{quebrado");
});

test("auditoria registra a conta verificada", () => {
  const lines = fs.readFileSync(path.join(dir, "audit_log.jsonl"), "utf-8").trim().split("\n").map((l) => JSON.parse(l));
  assert.ok(lines.some((l) => l.actorId === "escola" && l.action === "READ_DIARY_ENTRIES"));
});

test("chat descarta nome e diagnóstico e limita o histórico", () => {
  const parsed = chatBody.parse({
    messages: Array.from({ length: 50 }, () => ({ role: "user", content: "oi" })),
    userContext: { preferredName: "Ana", diagnosisStatus: "laudo_formal" },
  });
  assert.equal(parsed.messages.length, 20);
  assert.ok(!("userContext" in parsed));
});

test("página de callback só envia o código para a própria origem", async () => {
  const res = await fetch(base + "/auth/callback?code=abc");
  const html = await res.text();
  assert.match(html, /postMessage\(\{[^}]+\}, location\.origin\)/);
  assert.match(res.headers.get("content-security-policy") ?? "", /default-src 'none'/);
});
