import React from "react";
import { AlertCircle, Loader2, RefreshCw } from "lucide-react";
import type { LoadState } from "../../hooks/useClinicalData";

/** Só mostra a tela depois de ler o banco: um prontuário vazio por falha pareceria registro perdido. */
export const ClinicalLoadGate: React.FC<{ state: LoadState; onRetry: () => void; children: React.ReactNode }> = ({
  state,
  onRetry,
  children,
}) => {
  if (state === "ready") return <>{children}</>;
  return (
    <div role="status" className="p-8 rounded-2xl border border-slate-800 bg-slate-900 text-slate-200 text-sm text-center space-y-3">
      {state === "loading" ? (
        <p className="flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-teal-400" /> Carregando o prontuário...
        </p>
      ) : (
        <>
          <p className="flex items-center justify-center gap-2 font-semibold">
            <AlertCircle className="w-4 h-4 text-amber-400" /> Não foi possível ler o prontuário no banco agora.
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Tentar de novo
          </button>
        </>
      )}
    </div>
  );
};
