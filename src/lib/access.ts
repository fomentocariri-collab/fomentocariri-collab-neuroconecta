import type { UserProfile } from "../types";
import { ASSISTANT_LABEL } from "./assistant";

/**
 * Quem vê o quê. A tela segue esta tabela; quem protege os dados é o banco
 * (supabase/migrations/20261228190000_perfis_de_acesso.sql) e o Worker.
 */
export type AccessRole =
  | "superadmin"
  | "admin"
  | "psicologo"
  | "profissional_apoio"
  | "cuidador_educador"
  | "cuidador"
  | "cuidador_familiar"
  | "pcd"
  | "visitante";

export const ROLE_INFO: Record<AccessRole, { label: string; description: string; badge: string }> = {
  superadmin: { label: "Superadmin", description: "Gestão técnica e nomeação de administradores", badge: "bg-cyan-950 text-cyan-300 border-cyan-700" },
  admin: { label: "Administrador(a)", description: "Aprova perfis e escolhe os módulos de cada um", badge: "bg-sky-950 text-sky-300 border-sky-700" },
  psicologo: { label: "Psicólogo(a)", description: "Processo terapêutico, avaliações e relatórios", badge: "bg-indigo-950 text-indigo-300 border-indigo-700" },
  profissional_apoio: { label: "Terapeuta / Profissional de apoio", description: "Fono, TO, musicoterapia e psicopedagogia", badge: "bg-violet-950 text-violet-300 border-violet-700" },
  cuidador_educador: { label: "Professor(a) / Escola", description: "Atividades adaptadas, PEI e recados com a família", badge: "bg-amber-950 text-amber-300 border-amber-700" },
  cuidador: { label: "Cuidador(a)", description: "Apoio no dia a dia de quem você acompanha", badge: "bg-teal-950 text-teal-300 border-teal-700" },
  cuidador_familiar: { label: "Família", description: "Rotina, diário familiar e conversa com a escola", badge: "bg-emerald-950 text-emerald-300 border-emerald-700" },
  pcd: { label: "Pessoa neurodivergente", description: "Rotina, comunicação, regulação e autoconhecimento", badge: "bg-purple-950 text-purple-300 border-purple-700" },
  visitante: { label: "Visitante", description: "Conhece as ferramentas abertas, sem guardar dados de saúde", badge: "bg-slate-800 text-slate-300 border-slate-600" },
};

/** Perfis livres na primeira escolha; os demais, e qualquer troca depois dela, dependem de um administrador. */
export const FREE_ROLES: AccessRole[] = ["pcd", "cuidador_familiar", "cuidador", "visitante"];
export const APPROVAL_ROLES: AccessRole[] = ["psicologo", "profissional_apoio", "cuidador_educador"];
/** O que aparece para escolher ou pedir. Visitante é quem ainda não escolheu; admin não se pede. */
export const CHOOSABLE_ROLES: AccessRole[] = ["pcd", "cuidador_familiar", "cuidador", "cuidador_educador", "psicologo", "profissional_apoio"];

/** Contas só deste aparelho seguem a mesma regra do banco: o perfil se escolhe uma vez, entre os livres. */
export function localRole(current: unknown, wanted: unknown): AccessRole {
  const now = normalizeRole(current);
  if (now !== "visitante" && FREE_ROLES.includes(now)) return now;
  const next = normalizeRole(wanted);
  return FREE_ROLES.includes(next) ? next : "visitante";
}

const LEGACY_ROLES = new Map<unknown, AccessRole>([
  ["educador_aee", "cuidador_educador"],
  ["saude_caps", "profissional_apoio"],
  ["profissional_saude", "profissional_apoio"],
]);

export function normalizeRole(role: unknown): AccessRole {
  if (typeof role === "string" && Object.hasOwn(ROLE_INFO, role)) return role as AccessRole;
  return LEGACY_ROLES.get(role) ?? "visitante";
}

export function accessRole(profile: UserProfile, isSuperAdmin: boolean): AccessRole {
  if (isSuperAdmin) return "superadmin";
  const role = normalizeRole(profile.userRole);
  return role === "superadmin" ? "visitante" : role;
}

const OPEN: AccessRole[] = ["admin", "psicologo", "profissional_apoio", "cuidador_educador", "cuidador", "cuidador_familiar", "pcd", "visitante"];
const SIGNED: AccessRole[] = OPEN.filter((r) => r !== "visitante");
const SUPPORT: AccessRole[] = ["psicologo", "profissional_apoio", "cuidador_educador", "cuidador", "cuidador_familiar"];
const PROFESSIONALS: AccessRole[] = ["psicologo", "profissional_apoio", "cuidador_educador"];

export interface ModuleRule {
  id: string;
  label: string;
  roles: AccessRole[];
  /** Fixo: administração e prontuário não mudam pela tela de acessos. */
  locked?: boolean;
}

/** O superadmin vê todos. */
export const MODULES: ModuleRule[] = [
  { id: "rotina", label: "Rotina Visual", roles: SIGNED },
  { id: "humor", label: "Diário & Humor", roles: SIGNED.filter((r) => r !== "admin") },
  { id: "momento", label: "Avaliação do Momento", roles: OPEN },
  { id: "musicoterapia", label: "Som & Autorregulação", roles: OPEN },
  { id: "sensorial", label: "Regulação Sensorial", roles: OPEN },
  { id: "jogos", label: "Jogos & Relaxamento", roles: OPEN },
  { id: "agenda", label: "Agenda & Medicamentos", roles: SIGNED },
  { id: "chat", label: ASSISTANT_LABEL, roles: SIGNED },
  { id: "comunicacao", label: "Comunicação AAC", roles: OPEN },
  { id: "atividade", label: "Planejador de Atividades", roles: PROFESSIONALS },
  { id: "educacao", label: "Histórias & Roteiros", roles: OPEN },
  { id: "cuidador", label: "Cuidadores, Família & Escola", roles: SUPPORT },
  { id: "testes", label: "Centro de Testes", roles: ["psicologo", "profissional_apoio", "cuidador_familiar", "pcd"] },
  { id: "aprendizagem", label: "Perfil de Aprendizagem", roles: [...PROFESSIONALS, "cuidador_familiar", "pcd"] },
  { id: "relatorio", label: "Relatórios Funcionais", roles: [...PROFESSIONALS, "cuidador_familiar", "pcd"] },
  { id: "musicoterapia_clinica", label: "Musicoterapia: prontuário", roles: ["psicologo", "profissional_apoio"], locked: true },
  { id: "psicologia", label: "Psicologia: Aliança Terapêutica", roles: ["psicologo"], locked: true },
  { id: "acessos", label: "Usuários & Acessos", roles: ["admin"], locked: true },
  { id: "supabase", label: "Supabase & Auditoria", roles: [], locked: true },
  { id: "scripts", label: "Central de Scripts", roles: [], locked: true },
];

/** Diferenças gravadas em public.module_access, no formato `perfil:módulo`. */
export type ModuleOverrides = Record<string, boolean>;

export function canAccess(role: AccessRole, moduleId: string, overrides: ModuleOverrides = {}): boolean {
  const rule = MODULES.find((m) => m.id === moduleId);
  if (!rule) return false;
  if (role === "superadmin") return true;
  if (rule.locked) return rule.roles.includes(role);
  return overrides[`${role}:${moduleId}`] ?? rule.roles.includes(role);
}

/** Conta de criança ou adolescente: sem a IA, que é um serviço externo e não aceita menores de 18. */
export const DEPENDENT_OVERRIDES: ModuleOverrides = { "pcd:chat": false, "pcd:cuidador": false };

/** Primeira tela de cada perfil; se estiver desligada, a primeira liberada. */
export function homeModule(role: AccessRole, overrides: ModuleOverrides = {}): string {
  const preferred = role === "visitante" ? "momento" : role === "admin" ? "acessos" : role === "cuidador_educador" ? "educacao" : "chat";
  if (canAccess(role, preferred, overrides)) return preferred;
  return MODULES.find((m) => !m.locked && canAccess(role, m.id, overrides))?.id ?? preferred;
}

/** Área profissional gravada junto com o perfil; relatórios e recados usam este campo. */
export function professionalTypeFor(role: AccessRole): UserProfile["professionalRoleType"] {
  if (role === "psicologo") return "psicologo";
  if (role === "profissional_apoio") return "terapeuta";
  if (role === "cuidador_educador") return "educador";
  return undefined;
}
