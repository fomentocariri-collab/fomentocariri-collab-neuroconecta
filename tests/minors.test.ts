import assert from "node:assert/strict";
import { test } from "node:test";
import { canAccess, DEPENDENT_OVERRIDES, homeModule } from "../src/lib/access";
import { adultOn, isAdult, rememberRefusal, wasRefused } from "../src/lib/age";
import { messagesForAi } from "../src/lib/chatHistory";

test("maioridade no dia certo, no fuso do Cariri", () => {
  assert.equal(adultOn("2008-02-29"), "2026-03-01");
  // 28/12 às 23h no Cariri já é 29/12 em Londres.
  const now = new Date("2026-12-29T02:00:00Z");
  assert.equal(isAdult("2008-12-28", now), true);
  assert.equal(isAdult("2008-12-29", now), false);
  for (const bad of ["", undefined, "2008-02-30", "2027-01-01", "1890-01-01", "x"]) assert.equal(isAdult(bad, now), null);
});

test("conta de dependente não abre a IA, mesmo se o administrador ligar o módulo", () => {
  const rules = { "pcd:chat": true, ...DEPENDENT_OVERRIDES };
  assert.equal(canAccess("pcd", "chat", rules), false);
  assert.notEqual(homeModule("pcd", rules), "chat");
});

test("o nome da pessoa não vai para a IA", () => {
  const at = "10:00";
  const sent = messagesForAi([
    { id: "msg-welcome", role: "assistant", content: "Olá, Beatriz!", timestamp: at },
    { id: "u1", role: "user", content: "oi", timestamp: at },
    { id: "a1", role: "assistant", content: "Olá, Beatriz! Resposta pronta.", notice: "A IA não respondeu agora.", timestamp: at },
    { id: "u2", role: "user", content: "e agora?", timestamp: at },
    { id: "a2", role: "assistant", content: "Resposta da IA.", timestamp: at },
  ]);
  assert.ok(!JSON.stringify(sent).includes("Beatriz"));
  assert.deepEqual(sent.map((m) => m.content), ["oi", "e agora?", "Resposta da IA."]);
});

test("recusa por idade no formulário vale 24 horas e não guarda o e-mail", async () => {
  const saved = new Map<string, string>();
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) },
  });
  try {
    const now = Date.parse("2026-12-29T12:00:00Z");
    const hour = 60 * 60 * 1000;
    await rememberRefusal("Teen@x.com ", now);
    assert.equal(await wasRefused("teen@x.com", now + 23 * hour), true);
    assert.equal(await wasRefused("mae@x.com", now + hour), false);
    assert.equal(await wasRefused("teen@x.com", now + 24 * hour), false);
    assert.ok(![...saved.values()].join().toLowerCase().includes("teen"));
  } finally {
    if (before) Object.defineProperty(globalThis, "localStorage", before);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
