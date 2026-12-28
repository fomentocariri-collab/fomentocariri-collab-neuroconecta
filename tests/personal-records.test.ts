import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanLearningProfile, withoutSamples } from "../src/utils/sampleData";
import { localDay, streakOf } from "../src/utils/streak";

test("exemplos antigos somem e os registros da pessoa ficam", () => {
  const kept = withoutSamples([
    { id: "m1", name: "Suplemento de Magnésio & B6" },
    { id: "m2", name: "Melatonina", lastTakenDate: "20/12/2026" },
    { id: "m1", name: "Outro remédio" },
    { id: "log-1", note: "Ótima resposta à rotina visual matinal de café e hidratação." },
  ]);
  assert.deepEqual(kept.map((k: any) => k.name), ["Melatonina", "Outro remédio"]);
});

test("perfil de aprendizagem: sai o exemplo, fica o que a pessoa escreveu", () => {
  const sample = {
    gradeOrClass: "Ensino Fundamental II",
    engagementInterests: "Tecnologia, astronomia, programação em blocos e histórias em quadrinhos.",
    whatWorkedHistory: [{ date: "14/08", note: "Apresentação em dupla usando slides ilustrados gerou engajamento pleno sem ansiedade." }],
    whatDidNotWork: [],
  };
  assert.equal(cleanLearningProfile(sample), null);
  const mine = { date: "20/12", note: "Fones no recreio" };
  const clean = cleanLearningProfile({ ...sample, whatWorkedHistory: [mine, ...sample.whatWorkedHistory] });
  assert.deepEqual(clean?.whatWorkedHistory, [mine]);
  assert.equal(clean?.engagementInterests, "");
});

test("sequência conta dias seguidos e o dia de hoje em aberto não a quebra", () => {
  const today = new Date(2026, 11, 28, 23, 30);
  assert.equal(localDay(today), "2026-12-28");
  assert.equal(streakOf([], today), 0);
  assert.equal(streakOf(["2026-12-28", "2026-12-27", "2026-12-25"], today), 2);
  assert.equal(streakOf(["2026-12-27", "2026-12-26"], today), 2);
  assert.equal(streakOf(["2026-12-26"], today), 0);
});
