/** Avisos sobre registros que não chegaram ao banco. Quem mostra na tela é o SaveNoticeBanner. */
export interface SaveNotice {
  /** error: nada foi gravado. device: só existe neste aparelho. stale: a leitura do banco falhou. */
  kind: "error" | "device" | "stale";
  message: string;
}

const EVENT = "neuroconecta:save-notice";

function notify(notice: SaveNotice): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<SaveNotice>(EVENT, { detail: notice }));
}

export function onSaveNotice(listener: (notice: SaveNotice) => void): () => void {
  const handler = (e: Event) => listener((e as CustomEvent<SaveNotice>).detail);
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}

export function notifyNotSaved(what: string, reason?: string): void {
  notify({ kind: "error", message: `${what}: não foi salvo. ${reason || "Tente de novo em instantes."}` });
}

export function notifyDeviceOnly(what: string): void {
  notify({
    kind: "device",
    message: `${what}: ficou só neste aparelho e não foi para o banco. Outras pessoas e outros aparelhos não veem este registro.`,
  });
}

/** Falhou agora, mas ficou guardado e o app tenta de novo sozinho. */
export function notifyWaiting(what: string): void {
  notify({
    kind: "device",
    message: `${what}: por enquanto está só neste aparelho. O app envia ao banco quando você abrir esta tela de novo com conexão.`,
  });
}

export function notifyStaleRead(what: string): void {
  notify({ kind: "stale", message: `${what}: não foi possível ler do banco agora. O que aparece aqui pode estar incompleto ou desatualizado.` });
}
