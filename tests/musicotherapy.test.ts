import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";

// lib/supabase depende do Vite; aqui só interessa o que é enviado ao banco.
registerHooks({
  load: (url, context, next) =>
    /\/src\/lib\/supabase\.ts/.test(url)
      ? { format: "module", shortCircuit: true, source: "export const supabase = { auth: { getUser: async () => ({ data: {} }) } };" }
      : next(url, context),
});

const { supabase } = (await import("../src/lib/supabase")) as any;
const { musicotherapyService, rowToSession, sessionToRow, storageName } = await import("../src/services/musicotherapyService");
const { createBlankSession, isSigned } = await import("../src/data/musicTherapyData");

const kase = { id: "c1", patient_id: "p1", patient_name: "Bia", professional_id: "u1", professional_name: "Ana" } as any;
const blank = () => createBlankSession(3, "Bia", { name: "Ana", register: "R1" });

let calls: { op: string; payload?: any; filters: [string, unknown][] }[];
let answer: { data: any; error: any };
beforeEach(() => {
  calls = [];
  answer = { data: null, error: null };
  supabase.from = () => {
    const call: any = { op: "select", filters: [] };
    const q: any = new Proxy({}, {
      get: (_t, name: string) => {
        if (name === "then") return (ok: any) => ok(answer);
        return (...args: any[]) => {
          if (["insert", "update", "upsert", "delete"].includes(name)) calls.push(Object.assign(call, { op: name, payload: args[0] }));
          if (name === "eq") call.filters.push(args);
          return q;
        };
      },
    });
    return q;
  };
});

test("sessão em branco não traz nada marcado, pontuado ou escrito", () => {
  const s = blank();
  assert.match(s.id, /^[0-9a-f-]{36}$/);
  assert.ok(Object.values(s.goals).every((g) => !g.selected));
  assert.ok(Object.values(s.interventions).every((i) => !i.applied && i.techniquesUsed.length === 0));
  assert.ok(Object.values(s.observedResponses).every((r) => r.score === 0));
  assert.equal(s.evolutionSummary + s.interdisciplinaryAlignment + s.recommendationsForFamily + s.sensoryAlerts, "");
});

test("sessão vai ao banco e volta sem perder nada", () => {
  const s = blank();
  s.goals.atencao.selected = true;
  s.interventions.ritmo = { ...s.interventions.ritmo, applied: true, bpm: 80, details: "tambor" };
  s.observedResponses.interacao = { ...s.observedResponses.interacao, score: 4, notes: "ok" };
  Object.assign(s, { evolutionSummary: "a", interdisciplinaryAlignment: "b", recommendationsForFamily: "c", sensoryAlerts: "d" });
  const row = sessionToRow(s, kase, false);
  assert.deepEqual(row.selected_goal_ids, ["atencao"]);
  assert.deepEqual(JSON.parse(JSON.stringify(rowToSession(JSON.parse(JSON.stringify(row))))), JSON.parse(JSON.stringify(s)));
  assert.equal(isSigned(rowToSession(sessionToRow(s, kase, true) as any)), true);
});

test("registro novo é inserido; os demais só mudam na versão lida", async () => {
  const s = blank();
  answer.data = sessionToRow(s, kase, false);
  await musicotherapyService.saveSession(s, kase, false);
  assert.equal(calls[0].op, "insert");
  assert.equal(calls[0].payload.version, 1);
  calls = [];
  await musicotherapyService.saveSession({ ...s, version: 4 }, kase, true);
  assert.equal(calls[0].op, "update");
  assert.equal(calls[0].payload.version, 5);
  assert.deepEqual(calls[0].filters, [["id", s.id], ["version", 4]]);
});

test("nada atualizado vira erro, não sucesso", async () => {
  await assert.rejects(musicotherapyService.saveSession({ ...blank(), version: 2 }, kase, false), /já foi assinado ou mudou/);
});

test("falha de leitura não parece prontuário vazio", async () => {
  answer.error = { message: "TypeError: Failed to fetch" };
  await assert.rejects(musicotherapyService.getSessions("c1"), /Sem conexão/);
  answer.error = { code: "42501", message: "new row violates row-level security policy" };
  await assert.rejects(musicotherapyService.getGoals("c1"), /não tem permissão/);
});

test("arquivo: tipo e tamanho conferidos, nome seguro no caminho", async () => {
  await assert.rejects(musicotherapyService.uploadDocument(kase, new File(["x"], "a.exe"), { title: "x", category: "outro" }), /PDF, PNG ou JPEG/);
  assert.equal(storageName("Laudo João / nº 1.PDF"), "laudo-joao-n-1.pdf");
  assert.equal(storageName("../../x"), "documento.x");
});

test("a musicoterapia não grava conteúdo clínico no aparelho", () => {
  for (const f of ["services/musicotherapyService.ts", "components/musictherapy/MusicTherapyAssessmentForm.tsx",
    "components/musictherapy/MusicTherapyPlanManagement.tsx", "components/musictherapy/MusicTherapyCaseManagement.tsx",
    "components/musictherapy/MusicTherapySessionFlow.tsx", "components/musictherapy/MusicTherapyReportGenerator.tsx"]) {
    assert.doesNotMatch(readFileSync(`src/${f}`, "utf-8"), /localStorage/, f);
  }
});
