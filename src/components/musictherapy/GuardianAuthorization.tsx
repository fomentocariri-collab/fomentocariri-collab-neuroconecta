import React, { useCallback, useEffect, useState } from "react";
import { consentService, type AuthorizedPerson } from "../../services/consentService";

interface Props {
  professionalName: string;
  professionalRegister: string;
  selected: AuthorizedPerson | null;
  onSelect: (person: AuthorizedPerson | null) => void;
}

const reason = (e: unknown) => (e instanceof Error ? e.message : "Não foi possível concluir agora.");
export const formatCode = (code: string) => code.match(/.{1,4}/g)?.join("-") ?? code;

/** Atendimento de menor: o profissional gera um código e só vê a criança depois que o responsável autoriza. */
export const GuardianAuthorization: React.FC<Props> = ({ professionalName, professionalRegister, selected, onSelect }) => {
  const [people, setPeople] = useState<AuthorizedPerson[]>([]);
  const [invite, setInvite] = useState<{ code: string; expires_at: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      setPeople(await consentService.authorizedPeople());
    } catch (e) {
      setError(reason(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const generate = async () => {
    setBusy(true);
    setError("");
    try {
      setInvite(await consentService.createInvite(professionalName, professionalRegister));
    } catch (e) {
      setError(reason(e));
    }
    setBusy(false);
  };

  const button = "px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-xl font-semibold disabled:opacity-50";
  return (
    <div className="space-y-3 text-sm">
      <p className="text-slate-300 leading-relaxed">
        Gere um código e passe para a mãe, o pai ou o responsável legal. A pessoa entra na conta dela, abre <strong>Crianças e adolescentes</strong>, informa os dados e autoriza. O nome aparece aqui em seguida.
      </p>
      {people.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="font-semibold mb-1">Já autorizados</legend>
          {people.map((p) => (
            <label key={p.id} className="flex items-center gap-2 p-3 bg-slate-950 border border-slate-700 rounded-xl cursor-pointer">
              <input type="radio" name="authorized" checked={selected?.id === p.id} onChange={() => onSelect(p)} />
              {p.full_name}
            </label>
          ))}
        </fieldset>
      )}
      {invite && (
        <div className="p-3 bg-slate-950 border border-teal-700 rounded-xl" role="status">
          <p className="text-lg font-bold tracking-widest select-all">{formatCode(invite.code)}</p>
          <p className="text-slate-300">Vale uma vez, até {new Date(invite.expires_at).toLocaleDateString("pt-BR")}.</p>
        </div>
      )}
      {error && <p role="alert" className="text-rose-300">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={generate} className={button}>{invite ? "Gerar outro código" : "Gerar código"}</button>
        <button type="button" onClick={load} className={button}>Atualizar lista</button>
      </div>
    </div>
  );
};
