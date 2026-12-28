import React, { useEffect, useState } from "react";
import { Delete, Maximize2, Trash2, Volume2, X } from "lucide-react";
import { CARD_GROUPS, phraseOf, QUICK_CARDS, type AacCard } from "../content/aacCards";
import { speak, stopSpeaking } from "../utils/speak";

const action = "px-4 py-3 rounded-xl text-sm font-bold flex items-center gap-2 disabled:opacity-50 border";

/** Prancha de comunicação: tocar fala o cartão e monta a frase. Nada é gravado nem enviado. */
export const AacBoard: React.FC = () => {
  const [group, setGroup] = useState(CARD_GROUPS[0].id);
  const [phrase, setPhrase] = useState<AacCard[]>([]);
  const [typed, setTyped] = useState("");
  const [big, setBig] = useState<string | null>(null);
  const [silent, setSilent] = useState(false);

  useEffect(() => stopSpeaking, []);
  useEffect(() => {
    if (big === null) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setBig(null);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [big]);

  const say = (text: string) => {
    if (!speak(text)) setSilent(true);
  };
  const tap = (card: AacCard) => {
    setPhrase((prev) => [...prev, card]);
    say(card.say ?? card.label);
  };
  const full = [phraseOf(phrase), typed.trim()].filter(Boolean).join(" ");
  const cards = CARD_GROUPS.find((g) => g.id === group)!.cards;

  return (
    <div className="space-y-5">
      <section aria-label="Frase" className="p-4 bg-slate-900 border border-slate-800 rounded-2xl space-y-3">
        <div aria-live="polite" className="min-h-20 flex flex-wrap items-center gap-2 p-3 bg-slate-950 border border-slate-700 rounded-xl">
          {phrase.length === 0 && <span className="text-sm text-slate-400">Toque nos cartões para falar e montar uma frase.</span>}
          {phrase.map((c, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setPhrase((prev) => prev.filter((_, n) => n !== i))}
              title="Tirar da frase"
              className="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-100 text-sm font-bold"
            >
              <span aria-hidden="true">{c.symbol}</span> {c.label}
            </button>
          ))}
        </div>
        <input
          value={typed}
          maxLength={300}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Ou escreva aqui o que quer dizer"
          aria-label="Escrever o que quer dizer"
          className="w-full px-3 py-3 bg-slate-950 border border-slate-700 rounded-xl text-base text-slate-100"
        />
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!full} onClick={() => say(full)} className={`${action} bg-teal-600 border-teal-500 text-white`}>
            <Volume2 className="w-5 h-5" /> Falar
          </button>
          <button type="button" disabled={!full} onClick={() => setBig(full)} className={`${action} bg-slate-800 border-slate-700 text-slate-100`}>
            <Maximize2 className="w-5 h-5" /> Mostrar grande
          </button>
          <button type="button" disabled={!phrase.length} onClick={() => setPhrase((p) => p.slice(0, -1))} className={`${action} bg-slate-800 border-slate-700 text-slate-100`}>
            <Delete className="w-5 h-5" /> Apagar último
          </button>
          <button
            type="button"
            disabled={!full}
            onClick={() => {
              setPhrase([]);
              setTyped("");
              stopSpeaking();
            }}
            className={`${action} bg-slate-800 border-slate-700 text-slate-100`}
          >
            <Trash2 className="w-5 h-5" /> Limpar
          </button>
        </div>
        {silent && <p role="alert" className="text-sm text-amber-300">Este navegador não fala em voz alta. Use Mostrar grande.</p>}
      </section>

      <div className="grid grid-cols-3 sm:grid-cols-5 gap-3" role="group" aria-label="Respostas rápidas">
        {QUICK_CARDS.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={() => tap(c)}
            className="p-3 rounded-2xl border-2 border-teal-600 bg-slate-900 hover:bg-slate-800 text-slate-100 flex flex-col items-center gap-1"
          >
            <span aria-hidden="true" className="text-3xl">{c.symbol}</span>
            <span className="text-base font-bold">{c.label}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Grupos de cartões">
        {CARD_GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            aria-pressed={group === g.id}
            onClick={() => setGroup(g.id)}
            className={`px-4 py-2.5 rounded-xl text-sm font-bold border ${
              group === g.id ? "bg-teal-600 border-teal-500 text-white" : "bg-slate-900 border-slate-700 text-slate-200"
            }`}
          >
            {g.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3" role="group" aria-label="Cartões">
        {cards.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={() => tap(c)}
            className="min-h-28 p-3 rounded-2xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-100 flex flex-col items-center justify-center gap-2"
          >
            <span aria-hidden="true" className="text-4xl">{c.symbol}</span>
            <span className="text-sm font-bold text-center">{c.label}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-400">A fala usa a voz do seu aparelho. O que você monta aqui não é gravado nem enviado.</p>

      {big !== null && (
        <div role="dialog" aria-modal="true" aria-label="Frase em letra grande" className="fixed inset-0 z-[90] bg-white flex flex-col">
          <button type="button" autoFocus onClick={() => setBig(null)} className="self-end m-4 px-4 py-3 rounded-xl border-2 border-black text-black font-bold flex items-center gap-2">
            <X className="w-5 h-5" /> Fechar
          </button>
          <p className="flex-1 flex items-center justify-center p-6 text-center font-bold text-black text-4xl sm:text-6xl leading-tight break-words overflow-auto">{big}</p>
        </div>
      )}
    </div>
  );
};
