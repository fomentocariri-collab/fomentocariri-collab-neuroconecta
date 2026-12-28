import { supabaseClient, supabaseOrigin } from "./auth";
import type { Env } from "./env";

export type RecordKind =
  | "share_grant"
  | "diary_entry"
  | "sensory_record"
  | "functional_plan"
  | "pei_version"
  | "school_family_message";

export interface AuditEvent {
  actor_id: string;
  action: string;
  resource: string;
  resource_id?: string;
  subject_id: string;
  context: string;
}

/** Já existe um registro com a mesma chave. */
export class DuplicateError extends Error {}

/**
 * Registros que antes ficavam em data/storage/*.json. Aqui não há autorização:
 * quem decide o acesso é o lote1Service, sempre antes de chamar estes métodos.
 */
export interface RecordStore {
  get<T>(kind: RecordKind, id: string): Promise<T | null>;
  /** Mais recentes primeiro. */
  list<T>(kind: RecordKind, subjectIds: string[]): Promise<T[]>;
  /** Concessões ativas feitas para este e-mail. */
  grantsTo<T>(email: string): Promise<T[]>;
  /** Lança DuplicateError se a chave já existir. */
  insert(kind: RecordKind, id: string, subjectId: string, data: object): Promise<void>;
  put(kind: RecordKind, id: string, subjectId: string, data: object): Promise<void>;
  remove(kind: RecordKind, id: string): Promise<void>;
  audit(event: AuditEvent): Promise<void>;
}

/** E-mails variam em maiúsculas; a coluna subject_id guarda sempre a forma normalizada. */
export const subjectKey = (id: string) => id.trim().toLowerCase();

const UNIQUE_VIOLATION = "23505";
const PAGE = 1_000;

export function supabaseRecords(env: Env): RecordStore {
  const origin = supabaseOrigin(env);
  if (!origin || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY ausente no servidor");
  }
  const db = supabaseClient(origin, env.SUPABASE_SERVICE_ROLE_KEY);
  const records = () => db.from("server_records");
  const row = (kind: RecordKind, id: string, subjectId: string, data: object) => ({
    kind,
    id,
    subject_id: subjectKey(subjectId),
    data,
  });
  const check = (action: string, error: { code?: string; message: string } | null) => {
    if (!error) return;
    if (error.code === UNIQUE_VIOLATION) throw new DuplicateError(action);
    throw new Error(`Banco recusou ${action}: ${error.code ?? ""} ${error.message}`);
  };

  return {
    async get<T>(kind: RecordKind, id: string) {
      const { data, error } = await records().select("data").eq("kind", kind).eq("id", id).maybeSingle();
      check("leitura", error);
      return (data?.data as T | undefined) ?? null;
    },
    async list<T>(kind: RecordKind, subjectIds: string[]) {
      const all: T[] = [];
      // O Supabase corta cada resposta em 1.000 linhas sem avisar.
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await records()
          .select("data")
          .eq("kind", kind)
          .in("subject_id", [...new Set(subjectIds.map(subjectKey))])
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, from + PAGE - 1);
        check("listagem", error);
        all.push(...(data ?? []).map((r) => r.data as T));
        if ((data?.length ?? 0) < PAGE) return all;
      }
    },
    async grantsTo<T>(email: string) {
      const { data, error } = await records()
        .select("data")
        .eq("kind", "share_grant")
        .eq("data->>grantedToId", subjectKey(email))
        .eq("data->>status", "active")
        .order("created_at", { ascending: false })
        .limit(PAGE);
      check("listagem", error);
      return (data ?? []).map((r) => r.data as T);
    },
    async insert(kind, id, subjectId, data) {
      check("inclusão", (await records().insert(row(kind, id, subjectId, data))).error);
    },
    async put(kind, id, subjectId, data) {
      check("gravação", (await records().upsert(row(kind, id, subjectId, data))).error);
    },
    async remove(kind, id) {
      check("exclusão", (await records().delete().eq("kind", kind).eq("id", id)).error);
    },
    async audit(event) {
      check("auditoria", (await db.from("server_audit").insert(event)).error);
    },
  };
}
