import React, { useEffect, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { onSaveNotice, SaveNotice } from "../utils/saveNotice";

/** Fica na tela até a pessoa fechar: um aviso de registro perdido não pode sumir sozinho. */
export const SaveNoticeBanner: React.FC = () => {
  const [notices, setNotices] = useState<SaveNotice[]>([]);

  useEffect(
    () =>
      onSaveNotice((notice) =>
        setNotices((prev) => [...prev.filter((n) => n.message !== notice.message), notice].slice(-3))
      ),
    []
  );

  return (
    <div role="alert" className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] w-[min(92vw,34rem)] space-y-2">
      {notices.map((notice) => (
        <div
          key={notice.message}
          className={`flex items-start gap-3 p-4 rounded-2xl border shadow-xl text-sm font-semibold ${
            notice.kind === "error"
              ? "bg-rose-950 border-rose-600 text-rose-50"
              : "bg-amber-950 border-amber-600 text-amber-50"
          }`}
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="flex-1">{notice.message}</p>
          <button
            type="button"
            aria-label="Fechar aviso"
            onClick={() => setNotices((prev) => prev.filter((n) => n !== notice))}
            className="p-1 rounded-lg hover:bg-white/10 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
};
