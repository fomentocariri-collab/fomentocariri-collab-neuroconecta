import React, { useEffect, useState } from "react";
import { api, schoolMessages } from "../services/schoolMessages";
import type { ExtendedMoodLogEntry, FunctionalSupportPlan, PeiDraftVersion, ReceivedGrant, SensoryCheckinRecord } from "../types";

/** Só leitura: o que outra pessoa abriu para esta conta. */
interface Section {
  title: string;
  lines: string[];
}

const filled = (sections: Section[]) => sections.map((s) => ({ ...s, lines: s.lines.filter(Boolean) })).filter((s) => s.lines.length);

async function readShared(grant: ReceivedGrant): Promise<Section[]> {
  const id = encodeURIComponent(grant.subjectId);
  const diary = async () => (await api<{ entries: ExtendedMoodLogEntry[] }>("GET", `/api/diary/entries?subjectId=${id}`)).entries;
  switch (grant.resourceType) {
    case "plano_funcional":
    case "estrategias_comunicacao": {
      const { plan } = await api<{ plan: FunctionalSupportPlan }>("GET", `/api/functional-plan/${id}`);
      return filled([
        { title: "Como se comunica melhor", lines: plan.communicationPreferences },
        { title: "Sinais de sobrecarga", lines: plan.sensoryOverloadSigns },
        { title: "O que ajuda", lines: plan.helpfulStrategies },
        { title: "O que evitar", lines: plan.whatToAvoid },
        { title: "Como avisar sobre mudanças", lines: [plan.transitionAlerts ?? ""] },
        { title: "Como pede uma pausa", lines: [plan.breakRequestProtocol ?? ""] },
        { title: "Adaptações combinadas com a escola", lines: plan.schoolAccommodationsAgreed },
      ]);
    }
    case "rotina_escolar": {
      const [{ versions: [pei] }, entries] = await Promise.all([
        api<{ versions: PeiDraftVersion[] }>("GET", `/api/pei/versions/${id}`),
        diary(),
      ]);
      return filled([
        { title: pei ? `PEI de ${pei.studentName}, versão ${pei.version}` : "PEI", lines: pei ? [pei.schoolName, pei.grade ?? ""] : [] },
        { title: "Necessidades de apoio", lines: [pei?.functionalNeeds ?? ""] },
        { title: "Adaptações", lines: pei?.curricularAccommodations ?? [] },
        { title: "Metas", lines: (pei?.pedagogicalGoals ?? "").split("\n") },
        { title: "Notas da escola", lines: entries.filter((e) => e.entryType === "school_note").map((e) => `${e.date}: ${e.notes ?? ""}`) },
      ]);
    }
    case "necessidades_sensoriais": {
      const { records } = await api<{ records: SensoryCheckinRecord[] }>("GET", `/api/sensory/records?subjectId=${id}`);
      return filled([
        {
          title: "Registros sensoriais",
          lines: records.slice(0, 30).map((r) =>
            [`${r.date} às ${r.time}: energia ${r.energyLevel} de 5, sobrecarga ${r.sensoryOverloadLevel} de 5`, r.activeSensoryTags?.join(", "), r.notes]
              .filter(Boolean).join(". ")
          ),
        },
      ]);
    }
    default: {
      const type = grant.resourceType === "diario_pessoal" ? "personal" : "caregiver_observation";
      const entries = await diary();
      return filled([
        {
          title: type === "personal" ? "Diário" : "Observações de cuidado",
          lines: entries.filter((e) => (e.entryType || "personal") === type).slice(0, 50).map((e) => `${e.date}: ${e.notes || e.mood || "sem anotação"}`),
        },
      ]);
    }
  }
}

export const SharedWithMe: React.FC<{ labelOf: (type: ReceivedGrant["resourceType"]) => string }> = ({ labelOf }) => {
  const [grants, setGrants] = useState<ReceivedGrant[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<{ id: string; sections: Section[] | null } | null>(null);

  useEffect(() => {
    let active = true;
    schoolMessages.sharedWithMe().then(
      (list) => active && setGrants(list),
      (e) => active && setError(e instanceof Error ? e.message : "Não foi possível abrir.")
    );
    return () => {
      active = false;
    };
  }, []);

  const show = async (grant: ReceivedGrant) => {
    if (open?.id === grant.id) return setOpen(null);
    setOpen({ id: grant.id, sections: null });
    setError("");
    try {
      const sections = await readShared(grant);
      setOpen((now) => (now?.id === grant.id ? { id: grant.id, sections } : now));
    } catch {
      setOpen(null);
      setError("Não foi possível abrir. O acesso pode ter sido encerrado.");
    }
  };

  if (error && !grants) return <p role="alert" className="text-sm font-semibold text-rose-300">{error}</p>;
  if (!grants) return <p role="status" className="text-sm text-slate-400">Abrindo...</p>;
  return (
    <div className="space-y-3">
      {error && <p role="alert" className="text-sm font-semibold text-rose-300">{error}</p>}
      {grants.length === 0 && (
        <p className="p-6 text-center text-sm text-slate-300 bg-slate-950 rounded-2xl border border-slate-800">
          Ninguém compartilhou nada com esta conta. Para receber, informe o e-mail com que você entra no app.
        </p>
      )}
      {grants.map((g) => (
        <article key={g.id} className="p-4 bg-slate-950 border border-slate-800 rounded-2xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-sm text-slate-100">{g.subjectName || g.subjectId}</h3>
              <p className="text-xs text-slate-300">{labelOf(g.resourceType)}</p>
              {g.description && <p className="text-xs text-slate-400">{g.description}</p>}
            </div>
            <button type="button" onClick={() => show(g)} aria-expanded={open?.id === g.id} className="px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-sm font-bold">
              {open?.id === g.id ? "Fechar" : "Ver"}
            </button>
          </div>
          {open?.id === g.id && (
            <div className="border-t border-slate-800 pt-3 space-y-3 text-sm text-slate-200">
              {!open.sections && <p role="status">Abrindo...</p>}
              {open.sections?.length === 0 && <p>Ainda não há nada registrado aqui.</p>}
              {open.sections?.map((s) => (
                <section key={s.title}>
                  <h4 className="font-bold text-teal-300">{s.title}</h4>
                  <ul className="list-disc pl-5 space-y-1">
                    {s.lines.map((line, i) => <li key={i} className="break-words">{line}</li>)}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </article>
      ))}
    </div>
  );
};
