import { z } from "zod";

const id = z.string().trim().min(1).max(200);
const short = z.string().max(300);
const long = z.string().max(10_000);
const list = z.array(z.string().max(2_000)).max(100);
const level = z.number().min(1).max(5);

/** De quem são os dados. Os de menor só saem com a autorização declarada do responsável legal. */
const about = z.enum(["self", "adult", "minor"]);

// Campos fora do esquema são descartados: autoria, papel e datas vêm do servidor.

export const shareGrantBody = z.object({
  subjectName: short.optional(),
  grantedToName: z.string().trim().min(1).max(300),
  grantedToId: z.string().trim().toLowerCase().pipe(z.email()),
  relationship: z.enum(["mae_pai_responsavel", "cuidador", "professor_aee", "escola", "outro"]).default("outro"),
  context: z.enum(["familia_cuidador", "escola_educador", "geral"]),
  resourceType: z.enum([
    "plano_funcional",
    "estrategias_comunicacao",
    "rotina_escolar",
    "necessidades_sensoriais",
    "observacoes_cuidador",
    "diario_pessoal",
  ]),
  permission: z.enum(["VIEW", "CONTRIBUTE", "EDIT"]).default("VIEW"),
  description: z.string().max(1_000).optional(),
  about: about.default("self"),
  authorized: z.boolean().default(false),
});

export const channelBody = z.object({
  personName: z.string().trim().min(1).max(120),
  about,
  authorized: z.boolean().default(false),
  schoolName: z.string().trim().min(1).max(200),
  schoolEmail: z.string().trim().toLowerCase().pipe(z.email()),
});

export const diaryBody = z.object({
  id: id.optional(),
  subjectId: id.optional(),
  entryType: z.enum(["personal", "caregiver_observation", "school_note"]).default("personal"),
  date: short,
  time: short.optional(),
  mood: z.enum(["excelente", "calmo", "neutro", "sobrecarregado", "exausto"]).optional(),
  energyLevel: level.optional(),
  sensoryLevel: level.optional(),
  notes: long.optional(),
  triggers: list.optional(),
  privacyLevel: z.enum(["private", "shared_caregivers", "shared_school"]).optional(),
  contextTag: z
    .enum(["vitoria", "rotina", "gatilho", "comunicacao", "geral", "sala_de_aula", "intervalo"])
    .optional(),
});

export const sensoryBody = z.object({
  id: id.optional(),
  subjectId: id.optional(),
  date: short,
  time: short,
  energyLevel: level,
  sensoryOverloadLevel: level,
  notes: long.optional(),
  activeSensoryTags: list.default([]),
  groundingUsed: z.boolean().optional(),
  breathingUsed: z.boolean().optional(),
  audioUsed: z.boolean().optional(),
});

export const functionalPlanBody = z.object({
  id,
  subjectId: id,
  subjectName: short.optional(),
  communicationPreferences: list,
  sensoryOverloadSigns: list,
  helpfulStrategies: list,
  whatToAvoid: list,
  transitionAlerts: long,
  breakRequestProtocol: long,
  schoolAccommodationsAgreed: list,
  authorizedSupportContacts: z.array(z.object({ name: short, phone: short, role: short })).max(50),
  goals: list.optional(),
  sensoryAccommodations: list.optional(),
});

export const peiBody = z.object({
  subjectId: id,
  studentName: short,
  schoolName: short,
  school: short.optional(),
  grade: short,
  specialistName: short,
  functionalNeeds: long,
  sensoryAccommodations: list,
  sensoryNeeds: list.optional(),
  accommodations: list.optional(),
  curricularAccommodations: list,
  pedagogicalGoals: long,
  goals: list.optional(),
  status: z.enum(["minuta_rascunho", "em_revisao_equipe", "aprovado_com_familia"]),
  reviewNotes: long.optional(),
});

export const schoolFamilyBody = z.object({
  subjectId: id,
  authorContext: z.enum(["escola", "familia"]),
  type: z.enum([
    "SCHOOL_NOTE",
    "FAMILY_NOTE",
    "ROUTINE_UPDATE",
    "ACCOMMODATION_REQUEST",
    "ACCOMMODATION_FEEDBACK",
    "SUPPORT_STRATEGY",
    "MEETING_NOTE",
  ]),
  title: short,
  content: z.string().trim().min(1).max(10_000),
  date: short,
  time: short,
});
