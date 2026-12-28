/** Contas por idade. Quem decide é o banco (migração consentimento_menores); aqui é para avisar antes de enviar. */

/** Dia (AAAA-MM-DD) em que a pessoa completa 18 anos. Quem nasceu em 29/02 completa em 01/03. */
export function adultOn(birthDate: string): string {
  const [y, m, d] = birthDate.split("-").map(Number);
  return new Date(Date.UTC(y + 18, m - 1, d)).toISOString().slice(0, 10);
}

const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza", year: "numeric", month: "2-digit", day: "2-digit" });

/** null se a data não serve. */
export function isAdult(birthDate: string | undefined, now = new Date()): boolean | null {
  if (!birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null;
  const parsed = new Date(`${birthDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== birthDate) return null;
  const today = TODAY.format(now);
  if (birthDate > today || Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4)) > 120) return null;
  return adultOn(birthDate) <= today;
}

/** Recusa por idade vale por 24 horas para o mesmo e-mail. */
const REFUSAL_KEY = "neuroconecta_age_refusals";
const REFUSAL_MS = 24 * 60 * 60 * 1000;

async function emailCode(email: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email.trim().toLowerCase()));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

function validRefusals(now: number): Record<string, number> {
  try {
    const saved = JSON.parse(localStorage.getItem(REFUSAL_KEY) || "{}") as Record<string, number>;
    return Object.fromEntries(Object.entries(saved).filter(([, until]) => until > now));
  } catch {
    return {};
  }
}

/** Recusa no formulário: nada foi enviado, então o código do e-mail fica só neste aparelho. */
export async function rememberRefusal(email: string, now = Date.now()): Promise<void> {
  const saved = { ...validRefusals(now), [await emailCode(email)]: now + REFUSAL_MS };
  localStorage.setItem(REFUSAL_KEY, JSON.stringify(saved));
}

export async function wasRefused(email: string, now = Date.now()): Promise<boolean> {
  return (await emailCode(email)) in validRefusals(now);
}

export const REFUSED_NOTICE =
  "Este e-mail foi recusado por idade e não pode criar conta por 24 horas. Se você tem menos de 18 anos, peça para sua mãe, seu pai ou o responsável legal criar a conta dessa pessoa e abrir Crianças e adolescentes. Se você é uma pessoa adulta e errou a data, tente de novo depois desse prazo.";

export const MINOR_NOTICE =
  "Quem tem menos de 18 anos usa o NeuroConecta por uma conta criada pela mãe, pelo pai ou pelo responsável legal. Peça para essa pessoa criar a conta dela e, no menu do usuário, abrir Crianças e adolescentes.";
