import { useCallback, useEffect, useRef, useState } from "react";
import { useAccess } from "../contexts/AccessContext";
import { useAuth } from "../contexts/AuthContext";
import { supabase } from "../lib/supabase";
import { cleanLearningProfile, withoutSamples } from "../utils/sampleData";
import { notifyDeviceOnly, notifyNotSaved, notifyStaleRead, notifyWaiting } from "../utils/saveNotice";

/**
 * Registros da própria pessoa que não têm tabela própria, em public.personal_records.
 * O banco é a fonte; o aparelho guarda uma cópia e o que ainda não subiu.
 */
export type RecordKind = "medication" | "sensory_trigger" | "learning_profile" | "test_result" | "moment_assessment";

export interface PersonalRecord {
  id: string;
  /** Só no perfil de aprendizagem: de quem é, quando não é da própria conta. */
  personId?: string;
}

interface KindConfig {
  key: string;
  label: string;
  newestFirst?: boolean;
  /** Sem conexão, guarda no aparelho e envia depois. Nos demais, o que foi digitado continua no formulário. */
  keepOnFailure?: boolean;
  /** Lugares onde versões antigas guardavam o mesmo registro. */
  legacy?: () => any[];
}

const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function readList(key: string): any[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function legacyLearningProfiles(): any[] {
  const people = [{ id: "self", name: "Estudante" }, ...readList("neuroconecta_global_patients")];
  return people.flatMap(({ id, name }) => {
    try {
      const stored = JSON.parse(localStorage.getItem(`neuroconecta_profile_${name}`) || "null");
      const clean = stored && Array.isArray(stored.schoolBarriers) ? cleanLearningProfile(stored) : null;
      return clean ? [{ ...clean, id, personId: id === "self" ? undefined : id }] : [];
    } catch {
      return [];
    }
  });
}

const KINDS: Record<RecordKind, KindConfig> = {
  medication: { key: "neuroconecta_medications", label: "Medicamento" },
  sensory_trigger: { key: "neuroconecta_sensory_triggers", label: "Gatilho sensorial" },
  learning_profile: { key: "neuroconecta_learning_profiles", label: "Perfil de aprendizagem", legacy: legacyLearningProfiles },
  test_result: {
    key: "neuroconecta_test_history",
    label: "Resultado do teste",
    newestFirst: true,
    keepOnFailure: true,
    legacy: () => readList("neuroconecta_global_assessments_db"),
  },
  moment_assessment: {
    key: "neuroconecta_moment_assessments_v1",
    label: "Avaliação do momento",
    newestFirst: true,
    keepOnFailure: true,
  },
};

const pendingKey = (kind: RecordKind) => `neuroconecta_pending_${kind}`;

function readDevice(kind: RecordKind): { items: PersonalRecord[]; pending: Set<string>; firstTime: boolean } {
  const { key, legacy } = KINDS[kind];
  const items = readList(key);
  const firstTime = localStorage.getItem(pendingKey(kind)) === null;
  if (firstTime && legacy) {
    const known = new Set(items.map((i) => i.id));
    items.push(...legacy().filter((i) => i.id && !known.has(i.id)));
  }
  const clean = withoutSamples(items.filter((i) => i && i.id));
  // Antes do primeiro envio, tudo o que está no aparelho ainda falta subir.
  return { items: clean, pending: new Set(firstTime ? clean.map((i) => i.id) : readList(pendingKey(kind))), firstTime };
}

function writeDevice(kind: RecordKind, items: PersonalRecord[], pending?: Set<string>): void {
  try {
    localStorage.setItem(KINDS[kind].key, JSON.stringify(items));
    if (pending) localStorage.setItem(pendingKey(kind), JSON.stringify([...pending].filter((id) => items.some((i) => i.id === id))));
  } catch (e) {
    console.warn("Cópia no aparelho não atualizada:", e);
  }
}

/** Cadastro que só existe neste aparelho não tem par no banco. */
const canUpload = (item: PersonalRecord) => !item.personId || UUID.test(item.personId);

const toRow = (kind: RecordKind, owner: string, item: PersonalRecord) => ({
  owner_user_id: owner,
  kind,
  id: item.id,
  person_id: item.personId ?? null,
  data: item,
  updated_at: new Date().toISOString(),
});

const upload = (rows: ReturnType<typeof toRow>[], ignoreDuplicates = false) =>
  supabase.from("personal_records").upsert(rows, { onConflict: "owner_user_id,kind,id", ignoreDuplicates });

/** A conta aberta no Supabase, ou null para visitante e conta só deste aparelho. */
async function sessionUser(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

/** Testes enviados por versões antigas, que guardavam só o resumo. */
async function oldTestRows(owner: string): Promise<any[]> {
  const { data, error } = await supabase.from("test_history").select("*").eq("owner_user_id", owner).order("created_at", { ascending: false });
  if (error) throw error;
  return data.map((row: any) => ({
    id: row.id,
    userId: owner,
    testId: row.test_id,
    testTitle: row.test_title,
    date: row.date,
    score: Number(row.score),
    maxScore: Number(row.max_score),
    interpretationLevel: row.interpretation_level,
    technicalReview: row.interpretation_level || "Resultado registrado.",
    recommendation: "Este resultado veio de uma versão antiga do app, que guardava só a pontuação.",
  }));
}

/** Junta o banco com o que falta subir. O que está só no aparelho continua visível até ser confirmado. */
export async function loadRecords(kind: RecordKind, mayStore: boolean): Promise<PersonalRecord[]> {
  const config = KINDS[kind];
  const owner = await sessionUser();
  const device = readDevice(kind);
  if (!owner) return device.items;

  try {
    if (mayStore) {
      const waiting = device.items.filter((i) => device.pending.has(i.id) && canUpload(i));
      if (waiting.length) {
        // Na primeira vez, o que outro aparelho já enviou vale mais que a cópia antiga daqui.
        const rows = waiting.map((i) => toRow(kind, owner, i));
        const { error } = await upload(rows, device.firstTime);
        // Um registro recusado não pode segurar os outros.
        const results = error ? await Promise.all(rows.map((r) => upload([r], device.firstTime))) : rows.map(() => ({ error: null }));
        waiting.forEach((i, n) => !results[n].error && device.pending.delete(i.id));
        if (results.some((r) => r.error)) notifyWaiting(config.label);
      }
    }

    const { data, error } = await supabase
      .from("personal_records")
      .select("data")
      .eq("owner_user_id", owner)
      .eq("kind", kind)
      .order("created_at", { ascending: !config.newestFirst })
      .order("id", { ascending: !config.newestFirst });
    if (error) throw error;
    const saved = data.map((row: any) => row.data as PersonalRecord);
    if (kind === "test_result") {
      const known = new Set(saved.map((i) => i.id));
      saved.push(...(await oldTestRows(owner)).filter((t) => !known.has(t.id)));
    }

    const local = device.items.filter((i) => device.pending.has(i.id) || !canUpload(i));
    const localIds = new Set(local.map((i) => i.id));
    const kept = saved.filter((i) => !localIds.has(i.id));
    const items = config.newestFirst ? [...local, ...kept] : [...kept, ...local];
    // Quem não pode guardar no banco (visitante) continua com tudo por enviar, para quando escolher um perfil.
    writeDevice(kind, items, mayStore ? device.pending : device.firstTime ? undefined : device.pending);
    return items;
  } catch (e) {
    console.warn(`Falha ao ler ${kind}:`, e);
    notifyStaleRead(config.label);
    return device.items;
  }
}

/** true: a tela pode seguir. false: nada foi gravado e o aviso já apareceu. */
export async function saveRecord(kind: RecordKind, item: PersonalRecord, mayStore: boolean): Promise<boolean> {
  const config = KINDS[kind];
  const owner = await sessionUser();
  const toBank = !!owner && mayStore && canUpload(item);
  let error: { code?: string } | null = null;
  if (toBank) ({ error } = await upload([toRow(kind, owner, item)]));

  if (error && !config.keepOnFailure) {
    notifyNotSaved(
      config.label,
      item.personId && error.code === "42501"
        ? "Esta pessoa não está com a autorização registrada para você. Confira o cadastro dela."
        : "O que você escreveu continua na tela; tente de novo."
    );
    return false;
  }
  const { items, pending, firstTime } = readDevice(kind);
  const exists = items.some((i) => i.id === item.id);
  const updated = exists ? items.map((i) => (i.id === item.id ? item : i)) : config.newestFirst ? [item, ...items] : [...items, item];
  if (toBank && !error) pending.delete(item.id);
  else pending.add(item.id);
  writeDevice(kind, updated, firstTime ? undefined : pending);
  if (error) notifyWaiting(config.label);
  else if (!toBank) notifyDeviceOnly(config.label);
  return true;
}

export async function removeRecords(kind: RecordKind, ids: string[]): Promise<boolean> {
  const owner = await sessionUser();
  if (owner && ids.length) {
    const tables = kind === "test_result" ? ["personal_records", "test_history"] : ["personal_records"];
    for (const table of tables) {
      let query = supabase.from(table).delete().eq("owner_user_id", owner).in("id", ids);
      if (table === "personal_records") query = query.eq("kind", kind);
      const { error } = await query;
      if (error) {
        notifyNotSaved("Exclusão", "O registro continua guardado. Tente de novo em instantes.");
        return false;
      }
    }
  }
  const { items, pending, firstTime } = readDevice(kind);
  const gone = new Set(ids);
  if (kind === "test_result") localStorage.removeItem("neuroconecta_global_assessments_db");
  writeDevice(kind, items.filter((i) => !gone.has(i.id)), firstTime ? undefined : pending);
  return true;
}

export function usePersonalRecords<T extends PersonalRecord>(kind: RecordKind) {
  const { user } = useAuth();
  // O visitante conhece as ferramentas, mas o banco não guarda dados de saúde dele.
  const mayStore = useAccess().role !== "visitante";
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const changes = useRef(0);

  const reload = useCallback(async () => {
    let seen: number;
    let loaded: PersonalRecord[];
    do {
      seen = changes.current;
      loaded = await loadRecords(kind, mayStore);
    } while (seen !== changes.current); // algo foi salvo durante a leitura
    return loaded as T[];
  }, [kind, mayStore]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    reload().then((loaded) => {
      if (!active) return;
      setItems(loaded);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [reload, user?.id]);

  const save = useCallback(
    async (item: T) => {
      const ok = await saveRecord(kind, item, mayStore);
      if (ok) {
        changes.current++;
        setItems((prev) =>
          prev.some((i) => i.id === item.id)
            ? prev.map((i) => (i.id === item.id ? item : i))
            : KINDS[kind].newestFirst ? [item, ...prev] : [...prev, item]
        );
      }
      return ok;
    },
    [kind, mayStore]
  );

  const remove = useCallback(
    async (ids: string[]) => {
      const ok = await removeRecords(kind, ids);
      if (ok) {
        changes.current++;
        setItems((prev) => prev.filter((i) => !ids.includes(i.id)));
      }
      return ok;
    },
    [kind]
  );

  return { items, loading, save, remove };
}
