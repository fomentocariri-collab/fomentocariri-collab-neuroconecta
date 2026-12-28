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
import { ForbiddenError, HttpError } from "./http";
import type * as schema from "./lote1Schemas";
import { DuplicateError, subjectKey, type RecordKind, type RecordStore } from "./records";

const now = () => new Date().toISOString();

const newId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

/** Quem pede e de onde lê. A auditoria vem sempre antes da operação: nada acontece sem registro. */
export interface Context {
  actor: Actor;
  store: RecordStore;
}

function audit(
  { actor, store }: Context,
  action: string,
  resource: string,
  subjectId: string,
  context: string,
  resourceId?: string
): Promise<void> {
  return store.audit({
    actor_id: actor.id,
    action,
    resource,
    resource_id: resourceId,
    subject_id: subjectKey(subjectId),
    context,
  });
}

/** Mantém o id do cliente (usado depois para excluir), salvo se já existir. */
async function uniqueId(store: RecordStore, kind: RecordKind, requested: string | undefined, prefix: string) {
  return requested && !(await store.get(kind, requested)) ? requested : newId(prefix);
}

/** Os registros da própria pessoa podem estar no e-mail ou no id da conta. */
const ownIds = (actor: Actor) => (actor.email ? [actor.id, actor.email] : [actor.id]);

// --- AUTORIZAÇÃO ---
// Titular sempre pode. Outra pessoa só com concessão ativa, feita para ela e para aquele recurso.

/** Recursos do titular que esta pessoa pode ler (ou alterar, com write). */
async function grantedResources({ actor, store }: Context, subjectId: string, write: boolean) {
  const grants = await store.list<ShareGrant>("share_grant", [subjectId]);
  return new Set(
    grants
      .filter(
        (g) =>
          g.status === "active" &&
          isSameUser(actor, g.grantedToId) &&
          (!write || g.permission === "CONTRIBUTE" || g.permission === "EDIT")
      )
      .map((g) => g.resourceType)
  );
}

async function canAccess(ctx: Context, subjectId: string, resource: ShareResourceType, write = false) {
  return isSameUser(ctx.actor, subjectId) || (await grantedResources(ctx, subjectId, write)).has(resource);
}

async function assertAccess(ctx: Context, subjectId: string, resource: ShareResourceType, write = false) {
  if (!(await canAccess(ctx, subjectId, resource, write))) throw new ForbiddenError();
}

const DIARY_RESOURCE = {
  personal: "diario_pessoal",
  caregiver_observation: "observacoes_cuidador",
  school_note: "rotina_escolar",
} as const satisfies Record<string, ShareResourceType>;

// --- SHARE GRANTS SERVICE ---
export const ShareGrantsService = {
  async list(ctx: Context, subjectId: string): Promise<ShareGrant[]> {
    if (!isSameUser(ctx.actor, subjectId)) throw new ForbiddenError();
    return ctx.store.list("share_grant", ownIds(ctx.actor));
  },

  async create(ctx: Context, body: z.output<typeof schema.shareGrantBody>): Promise<ShareGrant> {
    if (ctx.actor.status === "dependent") {
      throw new ForbiddenError("Contas de crianças e adolescentes não compartilham registros.");
    }
    const subjectId = ctx.actor.email ?? ctx.actor.id;
    const grant: ShareGrant = {
      ...body,
      id: newId("grant"),
      subjectId,
      grantedBy: subjectId,
      status: "active",
      createdAt: now(),
      updatedAt: now(),
    };
    await audit(ctx, "GRANT_PERMISSION", "ShareGrant", subjectId, grant.context, grant.id);
    await ctx.store.insert("share_grant", grant.id, subjectId, grant);
    return grant;
  },

  async revoke(ctx: Context, grantId: string): Promise<ShareGrant | null> {
    const grant = await ctx.store.get<ShareGrant>("share_grant", grantId);
    // Concessão de outra pessoa responde como inexistente, para não confirmar que ela existe.
    if (!grant || !isSameUser(ctx.actor, grant.subjectId)) return null;

    const revoked: ShareGrant = { ...grant, status: "revoked", revokedAt: now(), updatedAt: now() };
    await audit(ctx, "REVOKE_PERMISSION", "ShareGrant", grant.subjectId, grant.context, grantId);
    await ctx.store.put("share_grant", grantId, grant.subjectId, revoked);
    return revoked;
  },
};

// --- DIARY & MOOD ENTRIES SERVICE ---
export const DiaryEntriesService = {
  async list(ctx: Context, subjectId: string) {
    const own = isSameUser(ctx.actor, subjectId);
    const granted = own ? null : await grantedResources(ctx, subjectId, false);
    const readable = Object.entries(DIARY_RESOURCE)
      .filter(([, resource]) => !granted || granted.has(resource))
      .map(([type]) => type);
    if (readable.length === 0) throw new ForbiddenError();

    await audit(ctx, "READ_DIARY_ENTRIES", "DiaryEntries", subjectId, readable.join(","));
    const all = await ctx.store.list<ExtendedMoodLogEntry>("diary_entry", own ? ownIds(ctx.actor) : [subjectId]);
    // Quantos registros íntimos existem também é informação íntima: não é revelada a terceiros.
    return { entries: all.filter((e) => readable.includes(e.entryType || "personal")), deniedPersonalEntriesCount: 0 };
  },

  async create(ctx: Context, body: z.output<typeof schema.diaryBody>): Promise<ExtendedMoodLogEntry> {
    const { actor, store } = ctx;
    const subjectId = body.subjectId ?? actor.email ?? actor.id;
    if (body.entryType === "personal") {
      if (!isSameUser(actor, subjectId)) {
        throw new ForbiddenError("Só a própria pessoa pode escrever no diário pessoal.");
      }
    } else {
      await assertAccess(ctx, subjectId, DIARY_RESOURCE[body.entryType], true);
    }

    const entry: ExtendedMoodLogEntry = {
      ...body,
      id: await uniqueId(store, "diary_entry", body.id, "entry"),
      subjectId,
      authorId: actor.id,
      authorName: actor.name,
      authorRole: actor.role,
      createdAt: now(),
    };
    await audit(ctx, "CREATE_DIARY_ENTRY", "DiaryEntry", subjectId, body.entryType, entry.id);
    await store.insert("diary_entry", entry.id, subjectId, entry);
    return entry;
  },

  /** Titular ou autor pode excluir. */
  async delete(ctx: Context, id: string): Promise<boolean> {
    const target = await ctx.store.get<ExtendedMoodLogEntry>("diary_entry", id);
    if (!target || !(isSameUser(ctx.actor, target.authorId) || isSameUser(ctx.actor, target.subjectId))) return false;

    const subjectId = target.subjectId || ctx.actor.id;
    await audit(ctx, "DELETE_DIARY_ENTRY", "DiaryEntry", subjectId, target.entryType || "personal", id);
    await ctx.store.remove("diary_entry", id);
    return true;
  },
};

// --- SENSORY CHECKIN RECORDS SERVICE ---
export const SensoryRecordsService = {
  async list(ctx: Context, subjectId: string): Promise<SensoryCheckinRecord[]> {
    await assertAccess(ctx, subjectId, "necessidades_sensoriais");
    await audit(ctx, "READ_SENSORY_RECORDS", "SensoryRecord", subjectId, "regulação_sensorial");
    return ctx.store.list("sensory_record", [subjectId]);
  },

  async create(ctx: Context, body: z.output<typeof schema.sensoryBody>): Promise<SensoryCheckinRecord> {
    const { actor, store } = ctx;
    const subjectId = body.subjectId ?? actor.email ?? actor.id;
    await assertAccess(ctx, subjectId, "necessidades_sensoriais", true);
    const record: SensoryCheckinRecord = {
      ...body,
      id: await uniqueId(store, "sensory_record", body.id, "sensory"),
      subjectId,
      authorId: actor.id,
      authorName: actor.name,
      createdAt: now(),
    };
    await audit(ctx, "CREATE_SENSORY_CHECKIN", "SensoryRecord", subjectId, "regulação_sensorial", record.id);
    await store.insert("sensory_record", record.id, subjectId, record);
    return record;
  },
};

// --- FUNCTIONAL SUPPORT PLAN SERVICE ---
async function readPlan(store: RecordStore, subjectId: string): Promise<FunctionalSupportPlan> {
  const saved = await store.get<FunctionalSupportPlan>("functional_plan", subjectKey(subjectId));
  if (saved) return saved;
  // Plano inicial padrão neuroafirmativo
  return {
    id: `plan-${subjectId}`,
    subjectId,
    version: 1,
    updatedAt: now(),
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
}

export const FunctionalPlanService = {
  async get(ctx: Context, subjectId: string): Promise<FunctionalSupportPlan> {
    await assertAccess(ctx, subjectId, "plano_funcional");
    await audit(ctx, "READ_FUNCTIONAL_PLAN", "FunctionalSupportPlan", subjectId, "apoio_individual");
    return readPlan(ctx.store, subjectId);
  },

  async update(ctx: Context, body: z.output<typeof schema.functionalPlanBody>): Promise<FunctionalSupportPlan> {
    await assertAccess(ctx, body.subjectId, "plano_funcional", true);
    const plan: FunctionalSupportPlan = {
      ...body,
      version: ((await readPlan(ctx.store, body.subjectId)).version || 1) + 1,
      updatedAt: now(),
      updatedBy: ctx.actor.id,
    };
    await audit(ctx, "UPDATE_FUNCTIONAL_PLAN", "FunctionalSupportPlan", plan.subjectId, "apoio_individual", plan.id);
    await ctx.store.put("functional_plan", subjectKey(plan.subjectId), plan.subjectId, plan);
    return plan;
  },
};

// --- PEI DRAFT VERSIONS SERVICE ---
// PEI e recados escola-família seguem a concessão "Rotina e Acomodações Escolares".
export const PeiService = {
  async list(ctx: Context, subjectId: string): Promise<PeiDraftVersion[]> {
    await assertAccess(ctx, subjectId, "rotina_escolar");
    await audit(ctx, "READ_PEI_VERSIONS", "PeiDraftVersion", subjectId, "educacao_especial_aee");
    const versions = await ctx.store.list<PeiDraftVersion>("pei_version", [subjectId]);
    return versions.sort((a, b) => b.version - a.version);
  },

  async createVersion(ctx: Context, body: z.output<typeof schema.peiBody>): Promise<PeiDraftVersion> {
    const { actor, store } = ctx;
    await assertAccess(ctx, body.subjectId, "rotina_escolar", true);
    const existing = await store.list<PeiDraftVersion>("pei_version", [body.subjectId]);
    const created: PeiDraftVersion = {
      ...body,
      id: newId("pei"),
      version: Math.max(0, ...existing.map((p) => p.version)) + 1,
      createdAt: now(),
      createdBy: actor.id,
      creatorRole: actor.role,
    };
    await audit(ctx, "CREATE_PEI_DRAFT_VERSION", "PeiDraftVersion", created.subjectId, "educacao_especial_aee", created.id);
    try {
      await store.insert("pei_version", created.id, created.subjectId, created);
    } catch (err) {
      if (err instanceof DuplicateError) {
        throw new HttpError(409, "Outra pessoa salvou uma versão do PEI agora. Atualize a tela e tente de novo.");
      }
      throw err;
    }
    return created;
  },
};

// --- SCHOOL-FAMILY BIDIRECTIONAL COMMUNICATION SERVICE ---
export const SchoolFamilyCommService = {
  async list(ctx: Context, subjectId: string): Promise<SchoolFamilyMessage[]> {
    await assertAccess(ctx, subjectId, "rotina_escolar");
    await audit(ctx, "READ_SCHOOL_FAMILY_MESSAGES", "SchoolFamilyMessage", subjectId, "rotina_escolar");
    return ctx.store.list("school_family_message", [subjectId]);
  },

  async create(ctx: Context, body: z.output<typeof schema.schoolFamilyBody>): Promise<SchoolFamilyMessage> {
    await assertAccess(ctx, body.subjectId, "rotina_escolar", true);
    const message: SchoolFamilyMessage = {
      ...body,
      id: newId("msg"),
      authorId: ctx.actor.id,
      authorName: ctx.actor.name,
      readByOtherContext: false,
      createdAt: now(),
    };
    await audit(
      ctx, "CREATE_SCHOOL_FAMILY_MESSAGE", "SchoolFamilyMessage", message.subjectId, message.authorContext, message.id
    );
    await ctx.store.insert("school_family_message", message.id, message.subjectId, message);
    return message;
  },

  /** Quem escreveu não marca a própria mensagem como lida. */
  async markRead(ctx: Context, id: string): Promise<boolean> {
    const target = await ctx.store.get<SchoolFamilyMessage>("school_family_message", id);
    if (!target || !(await canAccess(ctx, target.subjectId, "rotina_escolar"))) return false;
    if (isSameUser(ctx.actor, target.authorId)) {
      throw new ForbiddenError("A leitura é marcada por quem recebe a mensagem.");
    }
    await ctx.store.put("school_family_message", id, target.subjectId, { ...target, readByOtherContext: true });
    return true;
  },
};
