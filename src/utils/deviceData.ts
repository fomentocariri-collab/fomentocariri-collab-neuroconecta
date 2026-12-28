const APP_PREFIXES = ["neuroconecta_", "nc_"];

/** Preferências de tela, sem dado pessoal. Chave nova é apagada por padrão. */
const KEEP = new Set(["neuroconecta_sidebar_collapsed"]);

/** Valem para o aparelho, não para uma conta. Chave nova é tratada como da conta. */
const DEVICE_KEYS = new Set([
  ...KEEP,
  "neuroconecta_device_owner",
  "neuroconecta_account_uuid_map",
  "neuroconecta_active_user_id",
  "neuroconecta_age_refusals",
  "neuroconecta_supabase_custom_config",
]);
const OWNER_KEY = "neuroconecta_device_owner";
const VAULT = "nc_vault:";
const TEST_LISTS = ["neuroconecta_test_history", "neuroconecta_global_assessments_db"];
/** Quem usa sem entrar. */
export const GUEST = "guest";

const keysOf = (store: Storage): string[] =>
  Array.from({ length: store.length }, (_, i) => store.key(i)).filter((k): k is string => k !== null);

function removeWhere(store: Storage, matches: (key: string) => boolean): string[] {
  const keys = keysOf(store).filter(matches);
  keys.forEach((k) => store.removeItem(k));
  return keys;
}

function move(store: Storage, from: string, to: string): void {
  const value = store.getItem(from);
  // Remove antes de gravar: com o armazenamento cheio, não cabem as duas cópias.
  store.removeItem(from);
  if (value !== null) store.setItem(to, value);
}

const readList = (raw: string | null): any[] => {
  try {
    const list = JSON.parse(raw || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

/** Listas antigas misturavam testes de várias contas; cada teste volta para a conta que o fez. */
function returnTests(store: Storage, owner: string): void {
  for (const key of TEST_LISTS) {
    const list = readList(store.getItem(key));
    const isOther = (t: any) => /^[0-9a-f-]{36}$/.test(t?.userId ?? "") && t.userId !== owner;
    const others = list.filter(isOther);
    if (!others.length) continue;
    store.setItem(key, JSON.stringify(list.filter((t) => !isOther(t))));
    for (const id of new Set(others.map((t) => t.userId))) {
      const vaultKey = `${VAULT}${id}:${key}`;
      const kept = readList(store.getItem(vaultKey));
      const known = new Set(kept.map((t) => t.id));
      store.setItem(vaultKey, JSON.stringify([...kept, ...others.filter((t) => t.userId === id && !known.has(t.id))]));
    }
  }
}

/**
 * Entrega o aparelho a uma conta: guarda à parte os registros de quem usava antes e traz de volta os
 * de quem entra. As telas leem chaves sem dono, então só podem existir as da conta aberta.
 */
export function claimDevice(store: Storage, next: string): void {
  const owner = store.getItem(OWNER_KEY);
  // Aparelho ainda sem dono: os registros feitos antes do primeiro login são de quem entra.
  if (!owner && next === GUEST) return;
  if (owner && owner !== next) {
    keysOf(store)
      .filter((k) => k.startsWith("neuroconecta_") && !DEVICE_KEYS.has(k))
      .forEach((k) => move(store, k, `${VAULT}${owner}:${k}`));
    store.setItem(OWNER_KEY, next);
    const mine = `${VAULT}${next}:`;
    keysOf(store)
      .filter((k) => k.startsWith(mine))
      .forEach((k) => move(store, k, k.slice(mine.length)));
  } else if (!owner) {
    store.setItem(OWNER_KEY, next);
  }
  returnTests(store, next);
}

/** Remove a sessão do Supabase mesmo quando o servidor não respondeu ao logout. */
export function clearAuthTokens(store: Storage): string[] {
  return removeWhere(store, (k) => /^sb-.+-auth-token/.test(k));
}

/** Apaga deste navegador todos os registros do NeuroConecta, de todas as contas. */
export function purgeDeviceData(stores: Storage[]): string[] {
  return stores.flatMap((s) => removeWhere(s, (k) => !KEEP.has(k) && APP_PREFIXES.some((p) => k.startsWith(p))));
}
