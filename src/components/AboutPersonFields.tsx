import React from "react";
import type { ShareGrant } from "../types";

export type About = NonNullable<ShareGrant["about"]>;

/** De quem são os dados e a autorização que isso exige. O servidor confere de novo. */
export const AboutPersonFields: React.FC<{
  about: About;
  authorized: boolean;
  onChange: (about: About, authorized: boolean) => void;
}> = ({ about, authorized, onChange }) => (
  <div className="space-y-2">
    <label className="block space-y-1 text-xs font-bold text-slate-300">
      <span>De quem são estes dados?</span>
      <select
        value={about}
        onChange={(e) => onChange(e.target.value as About, false)}
        className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-sm text-slate-100"
      >
        <option value="self">Meus, sou maior de 18 anos</option>
        <option value="minor">De criança ou adolescente</option>
        <option value="adult">De outra pessoa adulta</option>
      </select>
    </label>
    {about !== "self" && (
      <label className="flex items-start gap-2 text-sm text-slate-200 cursor-pointer">
        <input
          type="checkbox"
          required
          checked={authorized}
          onChange={(e) => onChange(about, e.target.checked)}
          className="mt-1"
        />
        <span>
          {about === "minor"
            ? "Sou mãe, pai ou responsável legal e autorizo compartilhar estas informações com a conta indicada. Posso encerrar quando quiser."
            : "Esta pessoa sabe e concordou em compartilhar estas informações com a conta indicada."}
        </span>
      </label>
    )}
  </div>
);
