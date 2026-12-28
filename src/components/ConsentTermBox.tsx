import React, { useEffect, useState } from "react";
import { consentService, RELATIONSHIPS, type ConsentTerm, type Relationship } from "../services/consentService";

/** Termo em vigor, lido do banco: a versão aceita é a que aparece na tela. */
export function useConsentTerm(kind: "conta" | "atendimento") {
  const [term, setTerm] = useState<ConsentTerm | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    consentService.term(kind).then(
      (t) => active && setTerm(t),
      (e) => active && setError(e instanceof Error ? e.message : "Não foi possível abrir o termo.")
    );
    return () => {
      active = false;
    };
  }, [kind]);
  return { term, error };
}

export const TERM_CLOSED =
  "O cadastro de menores de 18 anos ainda não está liberado: o termo de consentimento está em revisão.";

interface Props {
  term: ConsentTerm;
  relationship: Relationship | "";
  onRelationship: (r: Relationship | "") => void;
  declared: boolean;
  onDeclared: (v: boolean) => void;
  what: string;
}

export const ConsentTermBox: React.FC<Props> = ({ term, relationship, onRelationship, declared, onDeclared, what }) => (
  <div className="space-y-4">
    {!term.approved && (
      <p className="p-3 bg-amber-950 border border-amber-700 rounded-xl text-sm text-amber-100">
        Termo em revisão. Só o superadmin pode usar, e só com pessoas fictícias.
      </p>
    )}
    <div>
      <h4 className="text-sm font-bold mb-1.5">Termo de consentimento (versão {term.version})</h4>
      <div tabIndex={0} className="max-h-56 overflow-y-auto p-4 bg-slate-950 border border-slate-700 rounded-xl text-sm text-slate-200 leading-relaxed whitespace-pre-line">
        {term.body}
      </div>
    </div>
    <label className="block text-sm font-semibold space-y-1.5">
      <span>Você é</span>
      <select
        required
        value={relationship}
        onChange={(e) => onRelationship(e.target.value as Relationship | "")}
        className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-600 rounded-xl text-slate-100"
      >
        <option value="">Escolha</option>
        {Object.entries(RELATIONSHIPS).map(([value, label]) => (
          <option key={value} value={value}>{label}</option>
        ))}
      </select>
    </label>
    <label className="flex items-start gap-3 text-sm leading-relaxed cursor-pointer">
      <input type="checkbox" required checked={declared} onChange={(e) => onDeclared(e.target.checked)} className="mt-1 w-4 h-4 shrink-0" />
      <span>Declaro que tenho 18 anos ou mais, que sou responsável legal por esta criança ou adolescente, que li o termo e que autorizo {what}.</span>
    </label>
  </div>
);
