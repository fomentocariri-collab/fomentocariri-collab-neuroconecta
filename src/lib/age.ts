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

export const MINOR_NOTICE =
  "Quem tem menos de 18 anos usa o NeuroConecta por uma conta criada pela mãe, pelo pai ou pelo responsável legal. Peça para essa pessoa criar a conta dela e, no menu do usuário, abrir Crianças e adolescentes.";
