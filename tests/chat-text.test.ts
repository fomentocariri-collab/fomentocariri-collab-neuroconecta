import assert from "node:assert/strict";
import { test } from "node:test";
import { chatTextToPlain, parseChatText } from "../src/lib/chatText";
import { getFallbackAssistantReply } from "../worker/chatFallback";

const bolds = (content: string) =>
  parseChatText(content).flatMap((l) => l.spans.filter((s) => s.bold).map((s) => s.text));

test("resposta no estilo do Gemini sai sem #, - nem asteriscos", () => {
  const reply = "### Seu dia\n\n- **Manhã:** beba *água*\n    - descanse\n* Tarde\n\n---\n\n1. Comece\n2) Pare\n> `Respire`";
  assert.equal(
    chatTextToPlain(reply),
    "Seu dia\n\n• Manhã: beba água\n  • descanse\n• Tarde\n\n1. Comece\n2) Pare\nRespire"
  );
  assert.deepEqual(bolds(reply), ["Seu dia", "Manhã:"]);
});

test("negrito dentro de itálico, sem par e com sublinhado", () => {
  assert.equal(chatTextToPlain("⚠️ *Use o botão **SOS Crise** ou ligue 188.*"), "⚠️ Use o botão SOS Crise ou ligue 188.");
  assert.deepEqual(bolds("***Atenção*** e __calma__"), ["Atenção", "calma"]);
  assert.deepEqual(parseChatText("Olá **mundo"), [
    { kind: "text", spans: [{ text: "Olá ", bold: false }, { text: "mundo", bold: false }] },
  ]);
});

test("texto comum não é alterado", () => {
  for (const text of ["2 * 3 * 4 = 24", "Nome: ______", "-5 graus", "arquivo_do_aluno_1", "#inclusão", "Olá [Nome do colega], tudo bem?", "bem-estar - sem pressa"]) {
    assert.equal(chatTextToPlain(text), text);
  }
});

test("tabela e link viram texto legível", () => {
  assert.equal(chatTextToPlain("| Hora | Tarefa |\n|---|:---:|\n| 8h | Café |"), "Hora · Tarefa\n8h · Café");
  assert.equal(chatTextToPlain("Veja [o guia](https://exemplo.org/a)"), "Veja o guia (https://exemplo.org/a)");
});

test("nenhuma resposta pronta mostra marcação", () => {
  const messages = ["crise", "organizar", "tarefa", "por escrito", "fone", "escola", "recusar", "respiração", "energia", "oi"];
  const roles = ["meu_apoio", "educacao", "familia_cuidado", "comunicacao_acessibilidade", "organizacao_rotina", "saude", "trabalho"];
  for (const message of messages) {
    for (const role of roles) {
      const plain = chatTextToPlain(getFallbackAssistantReply(message, role));
      assert.doesNotMatch(plain, /\*|^\s*(#|-)/m, `${message} / ${role}`);
      assert.doesNotMatch(plain, /^\[/, `${message} / ${role}`);
    }
  }
});
