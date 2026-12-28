import React from "react";

export type LogoutChoice = "erase" | "keep" | "cancel";

interface LogoutDialogProps {
  isLocalAccount: boolean;
  onChoose: (choice: LogoutChoice) => void;
}

export const LogoutDialog: React.FC<LogoutDialogProps> = ({ isLocalAccount, onChoose }) => (
  <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4">
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="logout-title"
      aria-describedby="logout-desc"
      onKeyDown={(e) => e.key === "Escape" && onChoose("cancel")}
      className="w-full max-w-md bg-slate-900 border border-slate-700 text-slate-100 rounded-2xl p-5 space-y-4"
    >
      <h2 id="logout-title" className="text-base font-bold">
        Outras pessoas usam este aparelho?
      </h2>
      <p id="logout-desc" className="text-sm text-slate-300 leading-relaxed">
        {isLocalAccount
          ? "Sua conta existe só neste aparelho. Se apagar, os registros não poderão ser recuperados. Faça um backup no seu perfil antes, se quiser guardá-los."
          : "Apagar remove deste aparelho os registros de todas as contas. O que já foi sincronizado continua na sua conta; o que ficou só aqui será perdido. Se guardar, eles ficam escondidos no app até você entrar de novo; em aparelho de uso coletivo, prefira apagar."}
      </p>
      <div className="flex flex-col gap-2">
        <button
          onClick={() => onChoose("erase")}
          className="px-4 py-2.5 bg-rose-700 hover:bg-rose-600 text-white rounded-xl text-sm font-bold"
        >
          Sair e apagar os dados deste aparelho
        </button>
        <button
          onClick={() => onChoose("keep")}
          className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 rounded-xl text-sm font-semibold"
        >
          Sair e guardar os dados para quando eu voltar
        </button>
        <button
          autoFocus
          onClick={() => onChoose("cancel")}
          className="px-4 py-2.5 text-slate-300 hover:text-white rounded-xl text-sm font-semibold"
        >
          Continuar conectado
        </button>
      </div>
    </div>
  </div>
);
