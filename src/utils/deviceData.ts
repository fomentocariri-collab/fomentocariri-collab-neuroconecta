const APP_PREFIXES = ["neuroconecta_", "nc_"];

/** Preferências de tela, sem dado pessoal. Chave nova é apagada por padrão. */
const KEEP = new Set(["neuroconecta_sidebar_collapsed"]);

function removeWhere(store: Storage, matches: (key: string) => boolean): string[] {
  const keys = Array.from({ length: store.length }, (_, i) => store.key(i)).filter(
    (k): k is string => k !== null && matches(k)
  );
  keys.forEach((k) => store.removeItem(k));
  return keys;
}

/** Remove a sessão do Supabase mesmo quando o servidor não respondeu ao logout. */
export function clearAuthTokens(store: Storage): string[] {
  return removeWhere(store, (k) => /^sb-.+-auth-token/.test(k));
}

/** Apaga deste navegador todos os registros do NeuroConecta, de todas as contas. */
export function purgeDeviceData(stores: Storage[]): string[] {
  return stores.flatMap((s) => removeWhere(s, (k) => !KEEP.has(k) && APP_PREFIXES.some((p) => k.startsWith(p))));
}
