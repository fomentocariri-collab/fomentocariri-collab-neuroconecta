import { supabase } from "../lib/supabase";
import {
  ShareGrant,
  ExtendedMoodLogEntry,
  SensoryCheckinRecord,
  FunctionalSupportPlan,
  PeiDraftVersion,
  SchoolFamilyMessage,
  UserProfile,
} from "../types";
import { notifyNotSaved, notifyStaleRead } from "../utils/saveNotice";

/** A identidade vai no token; o servidor ignora qualquer id ou papel declarado pelo navegador. */
export async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

/** Com sessão, só vale o que o servidor confirmar: fingir sucesso perderia o registro ou deixaria um acesso aberto. */
async function confirmOnServer(path: string, init: RequestInit): Promise<Response | null> {
  const headers = await authHeaders();
  if (!headers.Authorization) return null; // conta local: não há servidor a confirmar
  const res = await fetch(path, { ...init, headers }).catch(() => {
    throw new Error("Sem conexão com o servidor.");
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || "O servidor não confirmou a alteração.");
  }
  return res;
}

/** Grava no servidor e avisa na tela se falhar. O erro segue para o formulário não apagar o que foi digitado. */
async function saveOnServer(what: string, path: string, method: "POST" | "PUT", payload: unknown): Promise<any | null> {
  try {
    const res = await confirmOnServer(path, { method, body: JSON.stringify(payload) });
    return res ? await res.json() : null;
  } catch (e) {
    notifyNotSaved(what, `${e instanceof Error ? e.message : ""} O que você escreveu continua na tela; tente de novo.`.trim());
    throw e;
  }
}

/** Lê do servidor. null: use a cópia do aparelho. failed diz se a leitura falhou com a pessoa logada. */
async function readFromServer(what: string, path: string): Promise<{ data: any | null; failed: boolean }> {
  const headers = await authHeaders();
  if (!headers.Authorization) return { data: null, failed: false };
  try {
    const res = await fetch(path, { headers });
    if (res.ok) return { data: await res.json(), failed: false };
    if (res.status === 403) return { data: null, failed: false }; // sem permissão não é falha
  } catch (e) {
    console.warn(`Falha ao ler ${path}:`, e);
  }
  notifyStaleRead(what);
  return { data: null, failed: true };
}

export const Lote1Api = {
  // --- SHARE GRANTS ---
  async getShareGrants(subjectId: string, profile: UserProfile): Promise<ShareGrant[]> {
    const { data } = await readFromServer("Compartilhamentos", `/api/share-grants?subjectId=${encodeURIComponent(subjectId)}`);
    if (data) {
      localStorage.setItem(`neuroconecta_grants_${subjectId}`, JSON.stringify(data.grants));
      return data.grants;
    }
    const cached = localStorage.getItem(`neuroconecta_grants_${subjectId}`);
    return cached ? JSON.parse(cached) : [];
  },

  async createShareGrant(
    grant: Omit<ShareGrant, "id" | "status" | "createdAt" | "updatedAt">,
    profile: UserProfile
  ): Promise<ShareGrant> {
    const res = await confirmOnServer("/api/share-grants", { method: "POST", body: JSON.stringify(grant) });
    if (res) return (await res.json()).grant;
    // Fallback local
    const fallback: ShareGrant = {
      ...grant,
      id: `grant-local-${Date.now()}`,
      status: "active",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const cached = await this.getShareGrants(grant.subjectId, profile);
    const updated = [fallback, ...cached];
    localStorage.setItem(`neuroconecta_grants_${grant.subjectId}`, JSON.stringify(updated));
    return fallback;
  },

  async revokeShareGrant(grantId: string, subjectId: string, profile: UserProfile): Promise<boolean> {
    if (await confirmOnServer(`/api/share-grants/${encodeURIComponent(grantId)}/revoke`, { method: "PATCH" })) return true;
    const cached = await this.getShareGrants(subjectId, profile);
    const updated = cached.map((g) => (g.id === grantId ? { ...g, status: "revoked" as const } : g));
    localStorage.setItem(`neuroconecta_grants_${subjectId}`, JSON.stringify(updated));
    return true;
  },

  // --- DIARY & MOOD ENTRIES ---
  async getDiaryEntries(
    subjectId: string,
    profile: UserProfile
  ): Promise<{ entries: ExtendedMoodLogEntry[]; deniedPersonalEntriesCount: number }> {
    const { data } = await readFromServer("Diário", `/api/diary/entries?subjectId=${encodeURIComponent(subjectId)}`);
    if (data) {
      localStorage.setItem(`neuroconecta_diary_${subjectId}`, JSON.stringify(data.entries));
      return data;
    }
    // Fallback local com migração suave dos logs legados caso não existam
    const cached = localStorage.getItem(`neuroconecta_diary_${subjectId}`);
    if (cached) {
      return { entries: JSON.parse(cached), deniedPersonalEntriesCount: 0 };
    }

    // Tenta ler do legado global 'neuroconecta_mood_logs' preservando dados pré-existentes
    const legacy = localStorage.getItem("neuroconecta_mood_logs");
    if (legacy) {
      try {
        const parsed = JSON.parse(legacy);
        const migrated: ExtendedMoodLogEntry[] = parsed.map((item: any) => ({
          ...item,
          subjectId,
          entryType: item.entryType || "personal",
          authorName: item.authorName || profile.preferredName || "Usuário",
          authorRole: item.authorRole || profile.userRole || "pcd",
        }));
        localStorage.setItem(`neuroconecta_diary_${subjectId}`, JSON.stringify(migrated));
        return { entries: migrated, deniedPersonalEntriesCount: 0 };
      } catch (err) {
        console.error("Erro ao migrar dados legados:", err);
      }
    }

    return { entries: [], deniedPersonalEntriesCount: 0 };
  },

  async createDiaryEntry(entry: ExtendedMoodLogEntry, profile: UserProfile): Promise<ExtendedMoodLogEntry> {
    const saved = await saveOnServer("Registro do diário", "/api/diary/entries", "POST", entry);
    if (saved) return saved.entry;
    // Fallback local
    const fallback: ExtendedMoodLogEntry = {
      ...entry,
      id: entry.id || `entry-local-${Date.now()}`,
      authorId: profile.email || "local",
      authorName: profile.preferredName || "Usuário",
      authorRole: profile.userRole || "pcd",
      createdAt: new Date().toISOString(),
    };
    const key = `neuroconecta_diary_${entry.subjectId || profile.email || "default"}`;
    const raw = localStorage.getItem(key);
    const existing = raw ? JSON.parse(raw) : [];
    localStorage.setItem(key, JSON.stringify([fallback, ...existing]));
    // Também sincroniza com legado para manter compatibilidade
    localStorage.setItem("neuroconecta_mood_logs", JSON.stringify([fallback, ...existing]));
    return fallback;
  },

  async deleteDiaryEntry(id: string, subjectId: string, profile: UserProfile): Promise<boolean> {
    if (await confirmOnServer(`/api/diary/entries/${encodeURIComponent(id)}`, { method: "DELETE" })) return true;
    const key = `neuroconecta_diary_${subjectId}`;
    const raw = localStorage.getItem(key);
    if (raw) {
      const existing = JSON.parse(raw);
      const filtered = existing.filter((e: any) => e.id !== id);
      localStorage.setItem(key, JSON.stringify(filtered));
      localStorage.setItem("neuroconecta_mood_logs", JSON.stringify(filtered));
    }
    return true;
  },

  // --- SENSORY RECORDS ---
  async getSensoryRecords(subjectId: string, profile: UserProfile): Promise<SensoryCheckinRecord[]> {
    const { data } = await readFromServer("Registros sensoriais", `/api/sensory/records?subjectId=${encodeURIComponent(subjectId)}`);
    if (data) {
      localStorage.setItem(`neuroconecta_sensory_${subjectId}`, JSON.stringify(data.records));
      return data.records;
    }
    const cached = localStorage.getItem(`neuroconecta_sensory_${subjectId}`);
    return cached ? JSON.parse(cached) : [];
  },

  async createSensoryRecord(
    record: SensoryCheckinRecord,
    profile: UserProfile
  ): Promise<SensoryCheckinRecord> {
    const saved = await saveOnServer("Registro sensorial", "/api/sensory/records", "POST", record);
    if (saved) return saved.record;
    const fallback: SensoryCheckinRecord = {
      ...record,
      id: record.id || `sensory-local-${Date.now()}`,
      authorId: profile.email || "local",
      authorName: profile.preferredName || "Usuário",
      createdAt: new Date().toISOString(),
    };
    const key = `neuroconecta_sensory_${record.subjectId}`;
    const raw = localStorage.getItem(key);
    const existing = raw ? JSON.parse(raw) : [];
    localStorage.setItem(key, JSON.stringify([fallback, ...existing]));
    return fallback;
  },

  // --- FUNCTIONAL SUPPORT PLAN ---
  async getFunctionalPlan(subjectId: string, profile: UserProfile): Promise<FunctionalSupportPlan> {
    const { data, failed } = await readFromServer("Plano de apoio", `/api/functional-plan/${encodeURIComponent(subjectId)}`);
    if (data) {
      localStorage.setItem(`neuroconecta_plan_${subjectId}`, JSON.stringify(data.plan));
      return data.plan;
    }
    const cached = localStorage.getItem(`neuroconecta_plan_${subjectId}`);
    if (cached) return JSON.parse(cached);
    // Mostrar o modelo em branco aqui faria a pessoa salvá-lo por cima do plano verdadeiro.
    if (failed) throw new Error("Não foi possível ler o plano de apoio.");

    // Fallback padrão neuroafirmativo
    return {
      id: `plan-${subjectId}`,
      subjectId,
      version: 1,
      updatedAt: new Date().toISOString(),
      updatedBy: profile.preferredName || "Usuário",
      communicationPreferences: [
        "Prefere instruções diretas, claras e fracionadas por escrito.",
        "Em momentos de sobrecarga, aceita respostas por cartões de texto, apontamento ou chat.",
      ],
      sensoryOverloadSigns: [
        "Cobre os ouvidos ou apoia a cabeça na mesa.",
        "Inquietação motora e necessidade de stimming.",
        "Redução drástica ou suspensão da fala verbal espontânea (shutdown).",
      ],
      helpfulStrategies: [
        "Pausa no Cantinho da Calma ou ambiente com iluminação reduzida.",
        "Permissão irrestrita para uso de fones abafadores de ruído.",
        "Oferecer água fresca e dar tempo sem cobranças imediatas.",
      ],
      whatToAvoid: [
        "Não tocar a pessoa subitamente sem consentimento prévio.",
        "Não exigir contato visual direto nem insistir em explicações longas durante a crise.",
        "Não interpretar a sobrecarga como birra ou desafio à autoridade.",
      ],
      transitionAlerts: "Avisar com 5 a 10 minutos de antecedência sobre trocas de atividade ou horários.",
      breakRequestProtocol: "O aluno/indivíduo pode exibir o cartão de pausa visual para se retirar temporariamente.",
      schoolAccommodationsAgreed: [
        "Tempo estendido (50% a mais) em provas e trabalhos.",
        "Avaliações com enunciados diretos e opções de resposta com apoio visual.",
        "Assento posicionado longe de portas de grande fluxo e caixas de som.",
      ],
      authorizedSupportContacts: profile.emergencyContacts?.map((c) => ({
        name: c.name,
        phone: c.phone,
        role: c.relationship,
      })) || [],
    };
  },

  async updateFunctionalPlan(
    plan: FunctionalSupportPlan,
    profile: UserProfile
  ): Promise<FunctionalSupportPlan> {
    const saved = await saveOnServer("Plano de apoio", `/api/functional-plan/${encodeURIComponent(plan.subjectId)}`, "PUT", plan);
    if (saved) return saved.plan;
    const updated: FunctionalSupportPlan = {
      ...plan,
      version: (plan.version || 1) + 1,
      updatedAt: new Date().toISOString(),
      updatedBy: profile.preferredName || "Usuário",
    };
    localStorage.setItem(`neuroconecta_plan_${plan.subjectId}`, JSON.stringify(updated));
    return updated;
  },

  // --- PEI DRAFT VERSIONS ---
  async getPeiVersions(subjectId: string, profile: UserProfile): Promise<PeiDraftVersion[]> {
    const { data } = await readFromServer("Versões do PEI", `/api/pei/versions/${encodeURIComponent(subjectId)}`);
    if (data) {
      localStorage.setItem(`neuroconecta_pei_${subjectId}`, JSON.stringify(data.versions));
      return data.versions;
    }
    const cached = localStorage.getItem(`neuroconecta_pei_${subjectId}`);
    return cached ? JSON.parse(cached) : [];
  },

  async createPeiVersion(
    draft: Omit<PeiDraftVersion, "id" | "version" | "createdAt">,
    profile: UserProfile
  ): Promise<PeiDraftVersion> {
    const saved = await saveOnServer("Versão do PEI", "/api/pei/versions", "POST", draft);
    if (saved) return saved.version;
    const cached = await this.getPeiVersions(draft.subjectId, profile);
    const nextVer = cached.length > 0 ? Math.max(...cached.map((p) => p.version)) + 1 : 1;
    const fallback: PeiDraftVersion = {
      ...draft,
      id: `pei-local-v${nextVer}`,
      version: nextVer,
      createdAt: new Date().toISOString(),
    };
    const updated = [fallback, ...cached];
    localStorage.setItem(`neuroconecta_pei_${draft.subjectId}`, JSON.stringify(updated));
    return fallback;
  },

  // --- SCHOOL-FAMILY MESSAGES ---
  async getSchoolFamilyMessages(subjectId: string, profile: UserProfile): Promise<SchoolFamilyMessage[]> {
    const { data } = await readFromServer("Recados escola-família", `/api/school-family-comm/${encodeURIComponent(subjectId)}`);
    if (data) {
      localStorage.setItem(`neuroconecta_school_comm_${subjectId}`, JSON.stringify(data.messages));
      return data.messages;
    }
    const cached = localStorage.getItem(`neuroconecta_school_comm_${subjectId}`);
    return cached ? JSON.parse(cached) : [];
  },

  async createSchoolFamilyMessage(
    msg: Omit<SchoolFamilyMessage, "id" | "createdAt" | "readByOtherContext">,
    profile: UserProfile
  ): Promise<SchoolFamilyMessage> {
    const saved = await saveOnServer("Recado", "/api/school-family-comm", "POST", msg);
    if (saved) return saved.message;
    const fallback: SchoolFamilyMessage = {
      ...msg,
      id: `msg-local-${Date.now()}`,
      authorName: profile.preferredName || "Remetente",
      readByOtherContext: false,
      createdAt: new Date().toISOString(),
    };
    const cached = await this.getSchoolFamilyMessages(msg.subjectId, profile);
    const updated = [fallback, ...cached];
    localStorage.setItem(`neuroconecta_school_comm_${msg.subjectId}`, JSON.stringify(updated));
    return fallback;
  },
};
