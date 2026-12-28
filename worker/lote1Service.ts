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

/** O que a pessoa declarou ao compartilhar dados de outra. Fica junto da concessão, como comprovante. */
async function authorizationFor({ actor }: Context, about: "self" | "adult" | "minor", authorized: boolean) {
  if (about === "self") return undefined;
  if (!authorized) {
    throw new HttpError(400, about === "minor" ? "Confirme que você é responsável legal e autoriza." : "Confirme que a pessoa concordou.");
  }
  if (about === "minor" && !(await actor.minorsAllowed?.())) {
    throw new ForbiddenError("Compartilhar dados de criança ou adolescente ainda não está disponível: o termo de autorização está em revisão.");
  }
  return { statement: about === "minor" ? "responsavel_legal_autoriza" : "pessoa_adulta_concordou", confirmedAt: now(), confirmedBy: actor.id };
}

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
    const { authorized, ...fields } = body;
    const authorization = await authorizationFor(ctx, body.about, authorized);
    const grant: ShareGrant = {
      ...fields,
      authorization,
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

  /** O que outras pessoas abriram para esta conta. Os recados têm tela própria. */
  async received(ctx: Context) {
    if (!ctx.actor.email) return [];
    const grants = await ctx.store.grantsTo<ShareGrant>(ctx.actor.email);
    return grants
      .filter((g) => g.resourceType !== "recados_escola")
      .map(({ id, subjectId, subjectName, resourceType, description, createdAt }) => ({
        id, subjectId, subjectName, resourceType, description, createdAt,
      }));
  },

  async revoke(ctx: Context, grantId: string): Promise<ShareGrant | null> {
    const grant = await ctx.store.get<ShareGrant>("share_grant", grantId);
    // Concessão de outra pessoa responde como inexistente, para não confirmar que ela existe.
    // Na conversa com a escola, os dois lados podem encerrar.
    const received = grant?.resourceType === "recados_escola" && isSameUser(ctx.actor, grant.grantedToId);
    if (!grant || !(isSameUser(ctx.actor, grant.subjectId) || received)) return null;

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
/** Plano novo começa em branco: só a pessoa sabe o que vale para ela. */
const blankPlan = (subjectId: string): FunctionalSupportPlan => ({
  id: `plan-${subjectId}`,
  subjectId,
  version: 1,
  updatedAt: now(),
  updatedBy: subjectId,
  communicationPreferences: [],
  sensoryOverloadSigns: [],
  helpfulStrategies: [],
  whatToAvoid: [],
  transitionAlerts: "",
  breakRequestProtocol: "",
  schoolAccommodationsAgreed: [],
  authorizedSupportContacts: [],
});

const readPlan = async (store: RecordStore, subjectId: string): Promise<FunctionalSupportPlan> =>
  (await store.get<FunctionalSupportPlan>("functional_plan", subjectKey(subjectId))) ?? blankPlan(subjectId);

export const FunctionalPlanService = {
  async get(ctx: Context, subjectId: string): Promise<FunctionalSupportPlan> {
    if (await canAccess(ctx, subjectId, "plano_funcional")) {
      await audit(ctx, "READ_FUNCTIONAL_PLAN", "FunctionalSupportPlan", subjectId, "apoio_individual");
      return readPlan(ctx.store, subjectId);
    }
    // Quem recebeu só as estratégias de comunicação vê só essa parte do plano.
    await assertAccess(ctx, subjectId, "estrategias_comunicacao");
    await audit(ctx, "READ_FUNCTIONAL_PLAN", "FunctionalSupportPlan", subjectId, "estrategias_comunicacao");
    const plan = await readPlan(ctx.store, subjectId);
    return { ...blankPlan(subjectId), version: plan.version, updatedAt: plan.updatedAt, communicationPreferences: plan.communicationPreferences };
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

// --- CANAIS DE RECADO ESCOLA-FAMÍLIA ---
// Cada canal é uma concessão, sobre uma pessoa e para uma conta da escola. Os recados pertencem ao canal,
// e não à conta da família: assim a professora de um filho não lê os recados do outro.
const isChannelId = (id: string) => id.startsWith("grant-");

async function channelFor({ actor, store }: Context, id: string, write: boolean): Promise<{ grant: ShareGrant; mine: boolean }> {
  const grant = await store.get<ShareGrant>("share_grant", id);
  if (grant?.resourceType === "recados_escola") {
    const mine = isSameUser(actor, grant.subjectId);
    const active = grant.status === "active";
    if (mine && write && !active) throw new ForbiddenError("Este canal foi encerrado. Abra outro para voltar a conversar.");
    if (mine || (active && isSameUser(actor, grant.grantedToId))) return { grant, mine };
  }
  throw new ForbiddenError();
}

export const SchoolChannelsService = {
  async list(ctx: Context) {
    const own = await ctx.store.list<ShareGrant>("share_grant", ownIds(ctx.actor));
    const received = ctx.actor.email ? await ctx.store.grantsTo<ShareGrant>(ctx.actor.email) : [];
    const grants = [...new Map([...own, ...received].map((g) => [g.id, g])).values()].filter((g) => g.resourceType === "recados_escola");
    const messages = grants.length
      ? await ctx.store.list<SchoolFamilyMessage>("school_family_message", grants.map((g) => g.id))
      : [];
    return grants.map((g) => {
      const mine = isSameUser(ctx.actor, g.subjectId);
      const inside = messages.filter((m) => m.subjectId === g.id);
      return {
        id: g.id,
        mine,
        personName: g.subjectName ?? "",
        about: g.about,
        familyName: g.familyName ?? "Família",
        schoolName: g.grantedToName,
        schoolEmail: mine ? g.grantedToId : undefined,
        status: g.status,
        createdAt: g.createdAt,
        lastAt: inside[0]?.createdAt ?? g.createdAt,
        unread: inside.filter((m) => !m.readByOtherContext && m.authorContext === (mine ? "escola" : "familia")).length,
      };
    });
  },

  async create(ctx: Context, body: z.output<typeof schema.channelBody>): Promise<ShareGrant> {
    const { actor, store } = ctx;
    if (actor.status !== "adult") throw new ForbiddenError("Contas de crianças e adolescentes não abrem conversa com a escola.");
    if (["cuidador_educador", "psicologo", "profissional_apoio"].includes(actor.role)) {
      throw new ForbiddenError("Quem abre a conversa é a família. Peça que informe o e-mail da sua conta.");
    }
    if (isSameUser(actor, body.schoolEmail)) throw new HttpError(400, "Informe o e-mail da conta da escola, não o seu.");
    const authorization = await authorizationFor(ctx, body.about, body.authorized);
    const subjectId = actor.email ?? actor.id;
    const grant: ShareGrant = {
      id: newId("grant"),
      subjectId,
      subjectName: body.personName,
      familyName: actor.name,
      grantedBy: subjectId,
      grantedToName: body.schoolName,
      grantedToId: body.schoolEmail,
      relationship: "escola",
      context: "escola_educador",
      resourceType: "recados_escola",
      permission: "CONTRIBUTE",
      status: "active",
      about: body.about,
      authorization,
      createdAt: now(),
      updatedAt: now(),
    };
    await audit(ctx, "OPEN_SCHOOL_CHANNEL", "ShareGrant", subjectId, authorization?.statement ?? "proprio_titular", grant.id);
    await store.insert("share_grant", grant.id, subjectId, grant);
    return grant;
  },

  /** Marca como lidos os recados que o outro lado escreveu. */
  async markRead(ctx: Context, id: string): Promise<void> {
    const { mine } = await channelFor(ctx, id, false);
    const messages = await ctx.store.list<SchoolFamilyMessage>("school_family_message", [id]);
    const unread = messages.filter((m) => !m.readByOtherContext && m.authorContext === (mine ? "escola" : "familia"));
    await Promise.all(
      unread.map((m) => ctx.store.put("school_family_message", m.id, id, { ...m, readByOtherContext: true }))
    );
  },
};

// --- SCHOOL-FAMILY BIDIRECTIONAL COMMUNICATION SERVICE ---
export const SchoolFamilyCommService = {
  async list(ctx: Context, subjectId: string): Promise<SchoolFamilyMessage[]> {
    if (isChannelId(subjectId)) await channelFor(ctx, subjectId, false);
    else await assertAccess(ctx, subjectId, "rotina_escolar");
    await audit(ctx, "READ_SCHOOL_FAMILY_MESSAGES", "SchoolFamilyMessage", subjectId, "rotina_escolar");
    return ctx.store.list("school_family_message", [subjectId]);
  },

  async create(ctx: Context, body: z.output<typeof schema.schoolFamilyBody>): Promise<SchoolFamilyMessage> {
    const channel = isChannelId(body.subjectId) ? await channelFor(ctx, body.subjectId, true) : null;
    if (!channel) await assertAccess(ctx, body.subjectId, "rotina_escolar", true);
    const message: SchoolFamilyMessage = {
      ...body,
      // No canal, quem abriu é a família e quem recebeu é a escola: ninguém escolhe por qual lado fala.
      authorContext: channel ? (channel.mine ? "familia" : "escola") : body.authorContext,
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
