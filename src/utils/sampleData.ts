/**
 * Versões antigas do app abriam contas novas com registros inventados, e alguns foram salvos junto com os
 * verdadeiros. Aqui eles são reconhecidos pelo texto exato, para não aparecerem como se fossem da pessoa.
 */
const SAMPLE_TEXTS = new Set([
  "m1|Suplemento de Magnésio & B6",
  "m2|Melatonina",
  "tr-1|Sons repentinos de apitos ou fogos de artifício",
  "tr-2|Luzes fluorescentes de escritórios ou mercados",
  "log-1|Ótima resposta à rotina visual matinal de café e hidratação.",
]);

export function isSample(item: any): boolean {
  // Remédio de exemplo que a pessoa marcou como tomado passou a ser dela.
  if (item?.lastTakenDate || item?.takenDates?.length) return false;
  return SAMPLE_TEXTS.has(`${item?.id}|${item?.name ?? item?.trigger ?? item?.note}`);
}

export const withoutSamples = <T,>(list: T[]): T[] => list.filter((item) => !isSample(item));

const SAMPLE_PROFILE: Record<string, unknown> = {
  gradeOrClass: "Ensino Fundamental II",
  instructionPreferences: ["Passo a passo fracionado e visível no quadro", "Apoio visual com imagens e esquemas concretos"],
  instructionNotes: "Prefere orientações divididas em 2 a 3 passos consecutivos.",
  expressionModalities: [
    "Texto convencional escrito ou digitado",
    "Mapas conceituais e esquemas visuais",
    "Gravação de áudio ou relato oral guiado",
  ],
  expressionNotes: "Apresenta excelente síntese quando pode expressar-se por esquemas visuais ou gravação de voz.",
  helpfulResources: [
    "Quadro de rotina visual previsível",
    "Uso de abafador auricular em momentos com ruído elevado",
    "Sinal discreto para pausa de descompressão sensorial",
  ],
  engagementInterests: "Tecnologia, astronomia, programação em blocos e histórias em quadrinhos.",
  schoolBarriers: ["Ruído sonoro elevado (recreio, pátio, conversas múltiplas)", "Cópia exaustiva e demorada do quadro"],
};
const SAMPLE_NOTES = new Set([
  "Apresentação em dupla usando slides ilustrados gerou engajamento pleno sem ansiedade.",
  "Roteiro de 4 etapas escrito no canto da lousa evitou interrupções na atividade de matemática.",
  "Cópia direta de texto longo da lousa gerou estresse motor e sobrecarga; preferir folha impressa.",
]);

/** Tira do perfil de aprendizagem o que ainda é igual ao exemplo; o que a pessoa mudou fica. null: não sobrou nada. */
export function cleanLearningProfile<T extends Record<string, any>>(profile: T): T | null {
  const clean: Record<string, any> = { ...profile };
  for (const [field, sample] of Object.entries(SAMPLE_PROFILE)) {
    if (JSON.stringify(clean[field]) === JSON.stringify(sample)) clean[field] = Array.isArray(sample) ? [] : "";
  }
  for (const field of ["whatWorkedHistory", "whatDidNotWork"]) {
    clean[field] = (clean[field] ?? []).filter((entry: any) => !SAMPLE_NOTES.has(entry?.note));
  }
  const filled = [...Object.keys(SAMPLE_PROFILE), "whatWorkedHistory", "whatDidNotWork"].some((f) => clean[f]?.length);
  return filled ? (clean as T) : null;
}
