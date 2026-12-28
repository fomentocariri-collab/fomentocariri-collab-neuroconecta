import { useCallback, useEffect, useRef, useState } from "react";

export type LoadState = "loading" | "ready" | "error";

/** Lê do banco sempre que `key` muda. Resposta atrasada de outra chave é descartada. */
export function useClinicalData<T>(key: string | null, load: () => Promise<T>, initial: T) {
  const [data, setData] = useState<T>(initial);
  const [state, setState] = useState<LoadState>("loading");
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const latest = useRef(0);
  const loader = useRef(load);
  loader.current = load;
  const empty = useRef(initial);

  const reload = useCallback(async () => {
    const call = ++latest.current;
    setState("loading");
    setData(empty.current);
    if (key === null) return;
    try {
      const result = await loader.current();
      if (call !== latest.current) return;
      setData(result);
      setLoadedKey(key);
      setState("ready");
    } catch (e) {
      if (call !== latest.current) return;
      console.warn("Falha ao ler o prontuário:", e);
      setState("error");
    }
  }, [key]);

  useEffect(() => {
    reload();
    return () => {
      latest.current++;
    };
  }, [reload]);

  // No render em que a chave muda, o que está em memória ainda é da anterior.
  const current: LoadState = state === "ready" && loadedKey !== key ? "loading" : state;
  return { data, setData, state: current, reload };
}
