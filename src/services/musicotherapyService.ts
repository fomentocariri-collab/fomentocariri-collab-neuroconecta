import { supabase } from "../lib/supabase";
import type { MusicTherapySession } from "../types";
import type {
  ClinicalSessionRecord,
  MusicotherapistQualification,
  MusicotherapyAssessment,
  MusicotherapyCase,
  MusicotherapyDocument,
  MusicotherapyGoal,
  MusicotherapyIndication,
  MusicotherapyPlan,
  MusicotherapyReportVersion,
  MusicotherapySessionAddendum,
} from "../types/musicotherapy";
import { auditService, type AuditAction } from "./auditService";

/**
 * Prontuário de musicoterapia. O banco é a única cópia: nada clínico fica no aparelho, e toda
 * falha vira erro para a tela avisar. Quem pode ler ou gravar é decidido no banco
 * (supabase/migrations/20261228210000_musicoterapia.sql).
 */

const BUCKET = "musicotherapy-documents-private";
export const DOCUMENT_TYPES = ["application/pdf", "image/png", "image/jpeg"];
export const DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;

const STALE = "Este registro já foi assinado ou mudou em outro aparelho. Recarregue a página para ver a versão atual.";

function explain(error: { code?: string; message?: string }): Error {
  const message = error.message ?? "";
  if (/failed to fetch|networkerror|load failed/i.test(message)) return new Error("Sem conexão com o servidor.");
  if (error.code === "42501" || /row-level security/i.test(message)) return new Error("Gravação recusada: sua conta não tem permissão neste prontuário ou o responsável retirou a autorização.");
  if (error.code === "23505") return new Error("Este registro já tinha sido salvo. Recarregue a página para vê-lo.");
  if (error.code === "PGRST202" || error.code === "PGRST204" || error.code === "PGRST205") {
    return new Error("O banco ainda não recebeu a atualização da musicoterapia.");
  }
  return new Error(message || "O servidor não confirmou.");
}

async function run<T>(query: PromiseLike<{ data: T | null; error: any }>): Promise<T | null> {
  const { data, error } = await query;
  if (error) throw explain(error);
  return data;
}

const audit = (action: AuditAction, entityType: string, entityId: string, afterData?: object) =>
  auditService.log({ action, entityType, entityId, afterData, source: "musicotherapyService" });

/** Versão 0 é registro novo. Nos demais, só grava se ninguém tiver mudado a versão lida. */
async function saveVersioned<T extends { id: string; version: number }>(table: string, row: T): Promise<T> {
  const next = { ...row, version: row.version + 1 };
  const saved = await run<T>(
    row.version === 0
      ? supabase.from(table).insert(next).select().single()
      : supabase.from(table).update(next).eq("id", row.id).eq("version", row.version).select().maybeSingle()
  );
  if (!saved) throw new Error(STALE);
  await audit(row.version === 0 ? "RECORD_CREATED" : "RECORD_UPDATED", table, row.id, { version: next.version });
  return saved;
}

/** Formulário de sessão -> linha do banco. Assinatura e datas são preenchidas pelo servidor. */
export function sessionToRow(s: MusicTherapySession, c: MusicotherapyCase, sign: boolean) {
  return {
    id: s.id,
    case_id: c.id,
    patient_id: c.patient_id,
    patient_name: c.patient_name,
    professional_id: c.professional_id,
    professional_name: s.therapistName,
    professional_register: s.therapistRegister || null,
    session_number: s.sessionNumber,
    date: s.date,
    time: s.time || null,
    duration_minutes: s.durationMinutes,
    location: s.contextSetting,
    status: sign ? "signed" : "draft",
    selected_goal_ids: Object.values(s.goals).filter((g) => g.selected).map((g) => g.key),
    interventions: Object.values(s.interventions),
    clinical_interpretation: s.evolutionSummary,
    sensory_response: s.sensoryAlerts || null,
    next_steps: s.recommendationsForFamily || null,
    form_data: {
      goals: s.goals,
      observedResponses: s.observedResponses,
      therapistRole: s.therapistRole,
      interdisciplinaryAlignment: s.interdisciplinaryAlignment || "",
    },
    version: s.version,
  };
}

export function rowToSession(r: ClinicalSessionRecord): MusicTherapySession {
  const form = r.form_data;
  return {
    id: r.id,
    sessionNumber: r.session_number,
    date: r.date,
    time: r.time || undefined,
    durationMinutes: r.duration_minutes,
    patientName: r.patient_name,
    therapistName: r.professional_name,
    therapistRole: form.therapistRole,
    therapistRegister: r.professional_register || undefined,
    contextSetting: r.location,
    goals: form.goals,
    interventions: Object.fromEntries(r.interventions.map((i) => [i.key, i])) as MusicTherapySession["interventions"],
    observedResponses: form.observedResponses,
    evolutionSummary: r.clinical_interpretation,
    interdisciplinaryAlignment: form.interdisciplinaryAlignment,
    recommendationsForFamily: r.next_steps || "",
    sensoryAlerts: r.sensory_response || "",
    status: r.status,
    signedAt: r.signed_at || undefined,
    version: r.version,
  };
}

/** Nome seguro para o caminho do arquivo; o nome original fica na tabela. */
export function storageName(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  const clean = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();
  const base = clean(dot > 0 ? fileName.slice(0, dot) : fileName).slice(0, 60) || "documento";
  const ext = dot > 0 ? clean(fileName.slice(dot + 1)) : "";
  return ext ? `${base}.${ext}` : base;
}

export const musicotherapyService = {
  // Casos ---------------------------------------------------------------
  async getCases(): Promise<MusicotherapyCase[]> {
    return (await run<MusicotherapyCase[]>(
      supabase.from("musicotherapy_cases").select("*").neq("status", "archived").order("created_at", { ascending: false })
    )) ?? [];
  },

  /** Cadastra a pessoa e abre o caso na mesma operação. */
  async openCase(input: {
    patientName: string;
    birthDate?: string;
    pronouns?: string;
    ciptea?: string;
    diagnosisStatus?: string;
    professionalName: string;
    professionalRegister?: string;
    startDate: string;
  }): Promise<MusicotherapyCase> {
    const opened = await run<MusicotherapyCase>(
      supabase.rpc("mt_open_case", {
        p_patient_name: input.patientName,
        p_start_date: input.startDate,
        p_professional_name: input.professionalName,
        p_professional_register: input.professionalRegister || null,
        p_birth_date: input.birthDate || null,
        p_pronouns: input.pronouns || null,
        p_ciptea: input.ciptea || null,
        p_diagnosis_status: input.diagnosisStatus || null,
      })
    );
    if (!opened) throw new Error("O servidor não confirmou a abertura do prontuário.");
    await audit("RECORD_CREATED", "musicotherapy_cases", opened.id);
    return opened;
  },

  async getIndication(caseId: string): Promise<MusicotherapyIndication | null> {
    return run<MusicotherapyIndication>(
      supabase.from("musicotherapy_indications").select("*").eq("case_id", caseId)
        .order("created_at", { ascending: false }).limit(1).maybeSingle()
    );
  },

  async saveIndication(indication: Omit<MusicotherapyIndication, "created_at">): Promise<MusicotherapyIndication> {
    const saved = await run<MusicotherapyIndication>(
      supabase.from("musicotherapy_indications").upsert(indication).select().single()
    );
    await audit("RECORD_UPDATED", "musicotherapy_indications", indication.id);
    return saved!;
  },

  async getQualification(professionalId: string): Promise<MusicotherapistQualification | null> {
    return run<MusicotherapistQualification>(
      supabase.from("musicotherapist_qualifications").select("*").eq("professional_id", professionalId).maybeSingle()
    );
  },

  async saveQualification(qualification: MusicotherapistQualification): Promise<MusicotherapistQualification> {
    const saved = await run<MusicotherapistQualification>(
      supabase.from("musicotherapist_qualifications").upsert(qualification).select().single()
    );
    await audit("RECORD_UPDATED", "musicotherapist_qualifications", qualification.professional_id);
    return saved!;
  },

  // Avaliações ----------------------------------------------------------
  async getAssessments(caseId: string): Promise<MusicotherapyAssessment[]> {
    return (await run<MusicotherapyAssessment[]>(
      supabase.from("musicotherapy_assessments").select("*").eq("case_id", caseId).order("created_at", { ascending: false })
    )) ?? [];
  },

  saveAssessment: (assessment: Omit<MusicotherapyAssessment, "created_at" | "updated_at">) =>
    saveVersioned("musicotherapy_assessments", assessment) as Promise<MusicotherapyAssessment>,

  // Plano e metas -------------------------------------------------------
  async getPlan(caseId: string): Promise<MusicotherapyPlan | null> {
    return run<MusicotherapyPlan>(
      supabase.from("musicotherapy_plans").select("*").eq("case_id", caseId).eq("status", "active")
        .order("created_at", { ascending: false }).limit(1).maybeSingle()
    );
  },

  savePlan: (plan: Omit<MusicotherapyPlan, "created_at" | "updated_at">) =>
    saveVersioned("musicotherapy_plans", { ...plan, updated_at: new Date().toISOString() }) as Promise<MusicotherapyPlan>,

  async getGoals(caseId: string): Promise<MusicotherapyGoal[]> {
    return (await run<MusicotherapyGoal[]>(
      supabase.from("musicotherapy_goals").select("*").eq("case_id", caseId).order("created_at")
    )) ?? [];
  },

  async saveGoal(goal: MusicotherapyGoal): Promise<MusicotherapyGoal> {
    const saved = await run<MusicotherapyGoal>(supabase.from("musicotherapy_goals").upsert(goal).select().single());
    await audit("RECORD_UPDATED", "musicotherapy_goals", goal.id, { status: goal.status });
    return saved!;
  },

  // Sessões -------------------------------------------------------------
  async getSessions(caseId: string): Promise<MusicTherapySession[]> {
    const rows = await run<ClinicalSessionRecord[]>(
      supabase.from("musicotherapy_sessions").select("*").eq("case_id", caseId).order("session_number")
    );
    return (rows ?? []).map(rowToSession);
  },

  async saveSession(session: MusicTherapySession, c: MusicotherapyCase, sign: boolean): Promise<MusicTherapySession> {
    const saved = await saveVersioned<any>("musicotherapy_sessions", sessionToRow(session, c, sign));
    return rowToSession(saved as ClinicalSessionRecord);
  },

  /** Só rascunhos: o banco recusa apagar sessão assinada. */
  async deleteDraftSession(sessionId: string): Promise<void> {
    const gone = await run<{ id: string }[]>(
      supabase.from("musicotherapy_sessions").delete().eq("id", sessionId).select("id")
    );
    if (!gone?.length) throw new Error(STALE);
    await audit("RECORD_DELETED", "musicotherapy_sessions", sessionId);
  },

  async getAddenda(sessionId: string): Promise<MusicotherapySessionAddendum[]> {
    return (await run<MusicotherapySessionAddendum[]>(
      supabase.from("musicotherapy_session_addenda").select("*").eq("session_id", sessionId).order("version_number")
    )) ?? [];
  },

  /** Número e cópia da sessão original são preenchidos pelo banco. */
  async addAddendum(
    addendum: Pick<MusicotherapySessionAddendum, "id" | "session_id" | "addendum_text" | "reason" | "author_id" | "author_name">
  ): Promise<MusicotherapySessionAddendum> {
    const saved = await run<MusicotherapySessionAddendum>(
      supabase.from("musicotherapy_session_addenda").insert(addendum).select().single()
    );
    await audit("RECORD_CREATED", "musicotherapy_session_addenda", addendum.id, { session_id: addendum.session_id });
    return saved!;
  },

  // Documentos ----------------------------------------------------------
  async getDocuments(caseId: string): Promise<MusicotherapyDocument[]> {
    return (await run<MusicotherapyDocument[]>(
      supabase.from("musicotherapy_documents").select("*").eq("case_id", caseId).order("uploaded_at", { ascending: false })
    )) ?? [];
  },

  async uploadDocument(
    c: MusicotherapyCase,
    file: File,
    meta: { title: string; category: MusicotherapyDocument["category"]; notes?: string }
  ): Promise<MusicotherapyDocument> {
    if (!DOCUMENT_TYPES.includes(file.type)) throw new Error("Envie um arquivo PDF, PNG ou JPEG.");
    if (file.size > DOCUMENT_MAX_BYTES) throw new Error("O arquivo passa de 25 MB.");
    const id = crypto.randomUUID();
    const path = `${c.id}/${id}/${storageName(file.name)}`;
    const files = supabase.storage.from(BUCKET);
    await run(files.upload(path, file, { contentType: file.type }));
    try {
      const saved = await run<MusicotherapyDocument>(
        supabase.from("musicotherapy_documents").insert({
          id,
          case_id: c.id,
          patient_id: c.patient_id,
          title: meta.title,
          category: meta.category,
          file_name: file.name,
          file_path: path,
          file_size: file.size,
          mime_type: file.type,
          uploaded_by: c.professional_id,
          notes: meta.notes || null,
        }).select().single()
      );
      await audit("RECORD_CREATED", "musicotherapy_documents", id, { category: meta.category });
      return saved!;
    } catch (e) {
      // Sem a linha na tabela o arquivo ficaria guardado sem ninguém ver.
      await files.remove([path]).catch(() => {});
      throw e;
    }
  },

  /** O arquivo sai primeiro: se falhar, o documento continua na lista e dá para tentar de novo. */
  async deleteDocument(doc: MusicotherapyDocument): Promise<void> {
    await run(supabase.storage.from(BUCKET).remove([doc.file_path]));
    await run(supabase.from("musicotherapy_documents").delete().eq("id", doc.id));
    await audit("RECORD_DELETED", "musicotherapy_documents", doc.id);
  },

  /** Endereço temporário (1 minuto). Com download, o navegador baixa em vez de abrir. */
  async getDocumentUrl(doc: MusicotherapyDocument, download: boolean): Promise<string> {
    const data = await run<{ signedUrl: string }>(
      supabase.storage.from(BUCKET).createSignedUrl(doc.file_path, 60, download ? { download: doc.file_name } : undefined)
    );
    if (!data?.signedUrl) throw new Error("O servidor não liberou o arquivo.");
    await audit("VIEW_SENSITIVE", "musicotherapy_documents", doc.id);
    return data.signedUrl;
  },

  // Relatórios ----------------------------------------------------------
  async getLatestReport(caseId: string): Promise<MusicotherapyReportVersion | null> {
    return run<MusicotherapyReportVersion>(
      supabase.from("musicotherapy_reports").select("*").eq("case_id", caseId)
        .order("version", { ascending: false }).limit(1).maybeSingle()
    );
  },

  /** Cada exportação vira uma versão nova, que não pode ser alterada. */
  async saveReport(report: Omit<MusicotherapyReportVersion, "generated_at">): Promise<MusicotherapyReportVersion> {
    const saved = await run<MusicotherapyReportVersion>(supabase.from("musicotherapy_reports").insert(report).select().single());
    await audit("GENERATE_REPORT", "musicotherapy_reports", report.report_id, { version: report.version });
    return saved!;
  },
};
