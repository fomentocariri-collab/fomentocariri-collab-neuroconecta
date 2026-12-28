import { supabase } from "../lib/supabase";
import type { MusicotherapyCase } from "../types/musicotherapy";
import { authHeaders } from "./lote1Client";

/** Consentimento do responsável. As regras estão no banco: 20261228230000_consentimento_menores.sql. */

export type AccountStatus = "undeclared" | "adult" | "blocked_minor" | "dependent" | "dependent_paused" | "now_adult" | "age_refused";

export interface ConsentTerm {
  version: string;
  body: string;
  approved: boolean;
  /** Falso enquanto o termo está em revisão, salvo para o superadmin testar. */
  usable: boolean;
}

export interface Dependent {
  id: string;
  name: string;
  email: string;
  band: "child" | "adolescent";
  adult_on: string;
  paused: boolean;
  created_at: string;
  last_sign_in: string | null;
  records: number;
}

export interface CareConsent {
  id: string;
  person_name: string;
  professional_name: string;
  accepted_at: string;
  revoked_at: string | null;
}

export interface AuthorizedPerson {
  id: string;
  full_name: string;
  birth_date: string;
}

export const RELATIONSHIPS = { mae: "Mãe", pai: "Pai", tutor: "Tutor(a) legal", guardiao: "Guardião(ã) legal" } as const;
export type Relationship = keyof typeof RELATIONSHIPS;

async function call<T>(name: string, args?: object): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (!error) return data as T;
  if (/failed to fetch|networkerror|load failed/i.test(error.message)) throw new Error("Sem conexão com o servidor.");
  if (error.code === "PGRST202") throw new Error("O banco ainda não recebeu a atualização do consentimento.");
  // P0001 e 42501 com texto nosso; o resto não diz nada a quem usa.
  if (error.code === "P0001" || (error.code === "42501" && !/permission denied|row-level/i.test(error.message))) throw new Error(error.message);
  console.error(`Falha em ${name}:`, error);
  throw new Error("O servidor não confirmou. Tente de novo.");
}

async function post(path: string, body: object): Promise<void> {
  const res = await fetch(path, { method: "POST", headers: await authHeaders(), body: JSON.stringify(body) }).catch(() => {
    throw new Error("Sem conexão com o servidor.");
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "O servidor não confirmou.");
}

/** Data já informada no formulário de cadastro, para não perguntar duas vezes. Só em memória. */
let informedAtSignUp: string | null = null;
export const rememberBirthDate = (date: string | null) => void (informedAtSignUp = date);
export function takeBirthDate(): string | null {
  const date = informedAtSignUp;
  informedAtSignUp = null;
  return date;
}

export const consentService = {
  myStatus: () => call<AccountStatus>("my_account_status"),
  declareBirthDate: (date: string) => call<AccountStatus | "deleted">("declare_birth_date", { p_birth_date: date }),
  /** Apaga a conta aberta com um e-mail recusado por idade nas últimas 24 horas (20261229020000_recusa_por_idade.sql). */
  closeRefused: () => call<void>("close_refused_account"),

  async term(kind: "conta" | "atendimento"): Promise<ConsentTerm> {
    const [term] = await call<ConsentTerm[]>("current_consent_term", { p_kind: kind });
    if (!term) throw new Error("O termo de consentimento não foi encontrado.");
    return term;
  },

  dependents: () => call<Dependent[]>("my_dependents"),
  createDependent: (input: {
    name: string;
    email: string;
    birthDate: string;
    password: string;
    relationship: Relationship;
    termVersion: string;
    declared: boolean;
  }) => post("/api/dependents", input),
  setPassword: (id: string, password: string) => post(`/api/dependents/${id}/password`, { password }),
  pause: (id: string, paused: boolean) => call<void>("pause_dependent", { p_user: id, p_paused: paused }),
  revokeDependent: (id: string) => call<void>("revoke_dependent", { p_user: id }),

  async readInvite(code: string) {
    const [invite] = await call<{ professional_name: string; professional_register: string | null; role: string }[]>(
      "read_care_invite",
      { p_code: code }
    );
    return invite;
  },
  acceptInvite: (input: {
    code: string;
    name: string;
    birthDate: string;
    relationship: Relationship;
    termVersion: string;
    declared: boolean;
  }) =>
    call<void>("accept_care_invite", {
      p_code: input.code,
      p_name: input.name,
      p_birth_date: input.birthDate,
      p_relationship: input.relationship,
      p_term_version: input.termVersion,
      p_declared: input.declared,
    }),
  careConsents: () => call<CareConsent[]>("my_care_consents"),
  revokeCare: (id: string) => call<void>("revoke_care_consent", { p_id: id }),

  async createInvite(professionalName: string, professionalRegister: string) {
    const [invite] = await call<{ code: string; expires_at: string }[]>("create_care_invite", {
      p_professional_name: professionalName,
      p_professional_register: professionalRegister || null,
    });
    return invite;
  },
  authorizedPeople: () => call<AuthorizedPerson[]>("my_authorized_people"),
  openAuthorizedCase: (input: {
    personId: string;
    startDate: string;
    professionalName: string;
    professionalRegister?: string;
    pronouns?: string;
    ciptea?: string;
    diagnosisStatus?: string;
  }) =>
    call<MusicotherapyCase>("mt_open_authorized_case", {
      p_person: input.personId,
      p_start_date: input.startDate,
      p_professional_name: input.professionalName,
      p_professional_register: input.professionalRegister || null,
      p_pronouns: input.pronouns || null,
      p_ciptea: input.ciptea || null,
      p_diagnosis_status: input.diagnosisStatus || null,
    }),
};
