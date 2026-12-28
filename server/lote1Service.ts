import fs from "fs";
import path from "path";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import {
  ShareGrant,
  ShareResourceType,
  ExtendedMoodLogEntry,
  SensoryCheckinRecord,
  FunctionalSupportPlan,
  PeiDraftVersion,
  SchoolFamilyMessage,
} from "../src/types";
import { isSameUser, type Actor } from "./auth";
import type * as schema from "./lote1Schemas";

export class ForbiddenError extends Error {
  constructor(message = "Você não tem autorização para acessar estes dados.") {
    super(message);
  }
}

const STORAGE_DIR = process.env.LOTE1_STORAGE_DIR || path.join(process.cwd(), "data", "storage");
fs.mkdirSync(STORAGE_DIR, { recursive: true, mode: 0o700 });

const getFilePath = (filename: string) => path.join(STORAGE_DIR, filename);

/** Arquivo ausente é vazio; arquivo ilegível é erro, para a próxima gravação não apagar o que existe. */
function readJsonFile<T>(filename: string, empty: T): T {
  let raw: string;
  try {
    raw = fs.readFileSync(getFilePath(filename), "utf-8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return empty;
    throw err;
  }
  return JSON.parse(raw) as T;
}

/** Grava num temporário e renomeia: uma queda no meio não deixa o arquivo pela metade. */
function writeJsonFile<T>(filename: string, data: T): void {
  const file = getFilePath(filename);
  const tmp = `${file}.${randomUUID()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: "utf-8", mode: 0o600 });
  fs.renameSync(tmp, file);
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  action: string;
  resource: string;
  resourceId?: string;
  subjectId: string;
  timestamp: string;
  context: string;
}

/** Uma linha por evento, só acréscimo e sem descarte. O ator vem da sessão verificada. */
function logAudit(actor: Actor, entry: Omit<AuditLogEntry, "id" | "timestamp" | "actorId">): void {
  const line: AuditLogEntry = { ...entry, id: randomUUID(), actorId: actor.id, timestamp: new Date().toISOString() };
  fs.appendFileSync(getFilePath("audit_log.jsonl"), JSON.stringify(line) + "\n", { mode: 0o600 });
}

const now = () => new Date().toISOString();

/** Mantém o id do cliente (usado depois para excluir), salvo se já existir. */
const uniqueId = (requested: string | undefined, prefix: string, existing: { id: string }[]) =>
  requested && !existing.some((e) => e.id === requested) ? requested : `${prefix}-${randomUUID()}`;

// --- AUTORIZAÇÃO ---
// Titular sempre pode. Outra pessoa só com concessão ativa, feita para ela e para aquele recurso.

function hasGrant(actor: Actor, subjectId: string, resource: ShareResourceType, write: boolean): boolean {
  return readJsonFile<ShareGrant[]>("share_grants.json", []).some(
    (g) =>
      g.status === "active" &&
      g.subjectId.toLowerCase() === subjectId.toLowerCase() &&
      g.resourceType === resource &&
      isSameUser(actor, g.grantedToId) &&
      (!write || g.permission === "CONTRIBUTE" || g.permission === "EDIT")
  );
}

function canAccess(actor: Actor, subjectId: string, resource: ShareResourceType, write = false): boolean {
  return isSameUser(actor, subjectId) || hasGrant(actor, subjectId, resource, write);
}

function assertAccess(actor: Actor, subjectId: string, resource: ShareResourceType, write = false): void {
  if (!canAccess(actor, subjectId, resource, write)) throw new ForbiddenError();
}

const DIARY_RESOURCE = {
  personal: "diario_pessoal",
  caregiver_observation: "observacoes_cuidador",
  school_note: "rotina_escolar",
} as const satisfies Record<string, ShareResourceType>;

// --- SHARE GRANTS SERVICE ---
export const ShareGrantsService = {
  list(subjectId: string, actor: Actor): ShareGrant[] {
    if (!isSameUser(actor, subjectId)) throw new ForbiddenError();
    return readJsonFile<ShareGrant[]>("share_grants.json", []).filter((g) => isSameUser(actor, g.subjectId));
  },

  create(body: z.output<typeof schema.shareGrantBody>, actor: Actor): ShareGrant {
    const subjectId = actor.email ?? actor.id;
    const all = readJsonFile<ShareGrant[]>("share_grants.json", []);
    const grant: ShareGrant = {
      ...body,
      id: `grant-${randomUUID()}`,
      subjectId,
      grantedBy: subjectId,
      status: "active",
      createdAt: now(),
      updatedAt: now(),
    };
    writeJsonFile("share_grants.json", [grant, ...all]);
    logAudit(actor, {
      action: "GRANT_PERMISSION",
      resource: "ShareGrant",
      resourceId: grant.id,
      subjectId,
      context: grant.context,
    });
    return grant;
  },

  revoke(grantId: string, actor: Actor): ShareGrant | null {
    const all = readJsonFile<ShareGrant[]>("share_grants.json", []);
    // Concessão de outra pessoa responde como inexistente, para não confirmar que ela existe.
    const grant = all.find((g) => g.id === grantId && isSameUser(actor, g.subjectId));
    if (!grant) return null;

    grant.status = "revoked";
    grant.revokedAt = now();
    grant.updatedAt = now();
    writeJsonFile("share_grants.json", all);
    logAudit(actor, {
      action: "REVOKE_PERMISSION",
      resource: "ShareGrant",
      resourceId: grantId,
      subjectId: grant.subjectId,
      context: grant.context,
    });
    return grant;
  },
};

// --- DIARY & MOOD ENTRIES SERVICE ---
export const DiaryEntriesService = {
  list(subjectId: string, actor: Actor): { entries: ExtendedMoodLogEntry[]; deniedPersonalEntriesCount: number } {
    const isSubject = isSameUser(actor, subjectId);
    const readable = Object.entries(DIARY_RESOURCE)
      .filter(([, resource]) => canAccess(actor, subjectId, resource))
      .map(([type]) => type);
    if (readable.length === 0) throw new ForbiddenError();

    const entries = readJsonFile<ExtendedMoodLogEntry[]>("diary_entries.json", []).filter(
      (e) =>
        (isSubject ? isSameUser(actor, e.subjectId) : e.subjectId?.toLowerCase() === subjectId.toLowerCase()) &&
        readable.includes(e.entryType || "personal")
    );

    logAudit(actor, {
      action: "READ_DIARY_ENTRIES",
      resource: "DiaryEntries",
      subjectId,
      context: readable.join(","),
    });
    // Quantos registros íntimos existem também é informação íntima: não é revelada a terceiros.
    return { entries, deniedPersonalEntriesCount: 0 };
  },

  create(body: z.output<typeof schema.diaryBody>, actor: Actor): ExtendedMoodLogEntry {
    const subjectId = body.subjectId ?? actor.email ?? actor.id;
    if (body.entryType === "personal") {
      if (!isSameUser(actor, subjectId)) {
        throw new ForbiddenError("Só a própria pessoa pode escrever no diário pessoal.");
      }
    } else {
      assertAccess(actor, subjectId, DIARY_RESOURCE[body.entryType], true);
    }

    const all = readJsonFile<ExtendedMoodLogEntry[]>("diary_entries.json", []);
    const entry: ExtendedMoodLogEntry = {
      ...body,
      id: uniqueId(body.id, "entry", all),
      subjectId,
      authorId: actor.id,
      authorName: actor.name,
      authorRole: actor.declaredRole,
      createdAt: now(),
    };
    writeJsonFile("diary_entries.json", [entry, ...all]);
    logAudit(actor, {
      action: "CREATE_DIARY_ENTRY",
      resource: "DiaryEntry",
      resourceId: entry.id,
      subjectId,
      context: body.entryType,
    });
    return entry;
  },

  /** Titular ou autor pode excluir. */
  delete(id: string, actor: Actor): boolean {
    const all = readJsonFile<ExtendedMoodLogEntry[]>("diary_entries.json", []);
    const target = all.find((e) => e.id === id && (isSameUser(actor, e.authorId) || isSameUser(actor, e.subjectId)));
    if (!target) return false;

    writeJsonFile("diary_entries.json", all.filter((e) => e !== target));
    logAudit(actor, {
      action: "DELETE_DIARY_ENTRY",
      resource: "DiaryEntry",
      resourceId: id,
      subjectId: target.subjectId || actor.id,
      context: target.entryType || "personal",
    });
    return true;
  },
};

// --- SENSORY CHECKIN RECORDS SERVICE ---
export const SensoryRecordsService = {
  list(subjectId: string, actor: Actor): SensoryCheckinRecord[] {
    assertAccess(actor, subjectId, "necessidades_sensoriais");
    return readJsonFile<SensoryCheckinRecord[]>("sensory_records.json", []).filter((r) => r.subjectId === subjectId);
  },

  create(body: z.output<typeof schema.sensoryBody>, actor: Actor): SensoryCheckinRecord {
    const subjectId = body.subjectId ?? actor.email ?? actor.id;
    assertAccess(actor, subjectId, "necessidades_sensoriais", true);
    const all = readJsonFile<SensoryCheckinRecord[]>("sensory_records.json", []);
    const record: SensoryCheckinRecord = {
      ...body,
      id: uniqueId(body.id, "sensory", all),
      subjectId,
      authorId: actor.id,
      authorName: actor.name,
      createdAt: now(),
    };
    writeJsonFile("sensory_records.json", [record, ...all]);
    logAudit(actor, {
      action: "CREATE_SENSORY_CHECKIN",
      resource: "SensoryRecord",
      resourceId: record.id,
      subjectId,
      context: "regulação_sensorial",
    });
    return record;
  },
};

// --- FUNCTIONAL SUPPORT PLAN SERVICE ---
function readPlan(subjectId: string): FunctionalSupportPlan {
  const all = readJsonFile<Record<string, FunctionalSupportPlan>>("functional_plans.json", {});
  if (Object.hasOwn(all, subjectId)) return all[subjectId];
  // Plano inicial padrão neuroafirmativo
  const defaultPlan: FunctionalSupportPlan = {
    id: `plan-${subjectId}`,
    subjectId,
    version: 1,
    updatedAt: new Date().toISOString(),
    updatedBy: subjectId,
    communicationPreferences: [
      "Prefere instruções diretas, claras e fracionadas por escrito.",
      "Em momentos de sobrecarga, aceita respostas por cartões de texto, apontamento ou WhatsApp.",
    ],
    sensoryOverloadSigns: [
      "Cobre os ouvidos com as mãos ou abaixa a cabeça.",
      "Respiração curta ou inquietação motora (stimming aumentado).",
      "Redução drástica ou cessação espontânea da fala verbal (shutdown).",
    ],
    helpfulStrategies: [
      "Permitir ir ao Cantinho da Calma ou ambiente silencioso sem questionamentos.",
      "Uso liberado de fones abafadores de ruído.",
      "Oferecer um copo de água fresca e dar tempo sem cobranças.",
    ],
    whatToAvoid: [
      "Não tocar ou segurar o corpo sem consentimento prévio.",
      "Não exigir contato visual direto nem respostas imediatas.",
      "Não tratar a sobrecarga como birra, afronta ou desobediência.",
    ],
    transitionAlerts: "Avisar com 5 a 10 minutos de antecedência sobre qualquer mudança de sala, tarefa ou rotina.",
    breakRequestProtocol: "O aluno/indivíduo pode exibir o cartão de pausa visual ou sinalizar para se retirar temporariamente.",
    schoolAccommodationsAgreed: [
      "Tempo adicional de 50% em avaliações escritas.",
      "Enunciados claros e objetivos em avaliações.",
      "Assento afastado de portas e caixas de som.",
    ],
    authorizedSupportContacts: [],
  };
  return defaultPlan;
}

export const FunctionalPlanService = {
  get(subjectId: string, actor: Actor): FunctionalSupportPlan {
    assertAccess(actor, subjectId, "plano_funcional");
    return readPlan(subjectId);
  },

  update(body: z.output<typeof schema.functionalPlanBody>, actor: Actor): FunctionalSupportPlan {
    assertAccess(actor, body.subjectId, "plano_funcional", true);
    const plan: FunctionalSupportPlan = {
      ...body,
      version: (readPlan(body.subjectId).version || 1) + 1,
      updatedAt: now(),
      updatedBy: actor.id,
    };
    const all = readJsonFile<Record<string, FunctionalSupportPlan>>("functional_plans.json", {});
    writeJsonFile("functional_plans.json", { ...all, [body.subjectId]: plan });
    logAudit(actor, {
      action: "UPDATE_FUNCTIONAL_PLAN",
      resource: "FunctionalSupportPlan",
      resourceId: plan.id,
      subjectId: plan.subjectId,
      context: "apoio_individual",
    });
    return plan;
  },
};

// --- PEI DRAFT VERSIONS SERVICE ---
// PEI e recados escola-família seguem a concessão "Rotina e Acomodações Escolares".
export const PeiService = {
  list(subjectId: string, actor: Actor): PeiDraftVersion[] {
    assertAccess(actor, subjectId, "rotina_escolar");
    return readJsonFile<PeiDraftVersion[]>("pei_versions.json", [])
      .filter((p) => p.subjectId === subjectId)
      .sort((a, b) => b.version - a.version);
  },

  createVersion(body: z.output<typeof schema.peiBody>, actor: Actor): PeiDraftVersion {
    assertAccess(actor, body.subjectId, "rotina_escolar", true);
    const all = readJsonFile<PeiDraftVersion[]>("pei_versions.json", []);
    const version = Math.max(0, ...all.filter((p) => p.subjectId === body.subjectId).map((p) => p.version)) + 1;
    const created: PeiDraftVersion = {
      ...body,
      id: `pei-${randomUUID()}`,
      version,
      createdAt: now(),
      createdBy: actor.id,
      creatorRole: actor.declaredRole,
    };
    writeJsonFile("pei_versions.json", [created, ...all]);
    logAudit(actor, {
      action: "CREATE_PEI_DRAFT_VERSION",
      resource: "PeiDraftVersion",
      resourceId: created.id,
      subjectId: created.subjectId,
      context: "educacao_especial_aee",
    });
    return created;
  },
};

// --- SCHOOL-FAMILY BIDIRECTIONAL COMMUNICATION SERVICE ---
export const SchoolFamilyCommService = {
  list(subjectId: string, actor: Actor): SchoolFamilyMessage[] {
    assertAccess(actor, subjectId, "rotina_escolar");
    return readJsonFile<SchoolFamilyMessage[]>("school_family_messages.json", []).filter(
      (m) => m.subjectId === subjectId
    );
  },

  create(body: z.output<typeof schema.schoolFamilyBody>, actor: Actor): SchoolFamilyMessage {
    assertAccess(actor, body.subjectId, "rotina_escolar", true);
    const all = readJsonFile<SchoolFamilyMessage[]>("school_family_messages.json", []);
    const message: SchoolFamilyMessage = {
      ...body,
      id: `msg-${randomUUID()}`,
      authorId: actor.id,
      authorName: actor.name,
      readByOtherContext: false,
      createdAt: now(),
    };
    writeJsonFile("school_family_messages.json", [message, ...all]);
    logAudit(actor, {
      action: "CREATE_SCHOOL_FAMILY_MESSAGE",
      resource: "SchoolFamilyMessage",
      resourceId: message.id,
      subjectId: message.subjectId,
      context: message.authorContext,
    });
    return message;
  },

  /** Quem escreveu não marca a própria mensagem como lida. */
  markRead(id: string, actor: Actor): boolean {
    const all = readJsonFile<SchoolFamilyMessage[]>("school_family_messages.json", []);
    const target = all.find((m) => m.id === id);
    if (!target || !canAccess(actor, target.subjectId, "rotina_escolar")) return false;
    if (isSameUser(actor, target.authorId)) throw new ForbiddenError("A leitura é marcada por quem recebe a mensagem.");
    target.readByOtherContext = true;
    writeJsonFile("school_family_messages.json", all);
    return true;
  },
};
