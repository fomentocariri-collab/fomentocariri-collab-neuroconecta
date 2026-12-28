import React, { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, List, Volume2 } from "lucide-react";
import { STORIES, type SocialStory } from "../content/stories";
import { speak, stopSpeaking } from "../utils/speak";

const secondary = "px-4 py-3 rounded-xl border border-slate-700 bg-slate-800 text-slate-100 text-sm font-bold flex items-center gap-2 disabled:opacity-50";

const Reader: React.FC<{ story: SocialStory; onBack: () => void }> = ({ story, onBack }) => {
  const [step, setStep] = useState(0);
  const [all, setAll] = useState(false);
  const [silent, setSilent] = useState(false);
  useEffect(() => stopSpeaking, []);
  const go = (to: number) => {
    stopSpeaking();
    setStep(to);
  };
  const listen = () => setSilent(!speak(all ? story.steps.map((s) => s.text).join(" ") : story.steps[step].text));
  const last = step === story.steps.length - 1;

  return (
    <article className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-slate-100">
          <span aria-hidden="true">{story.symbol}</span> {story.title}
        </h2>
        <button type="button" onClick={onBack} className={secondary}>Voltar às histórias</button>
      </div>

      {all ? (
        <ol className="space-y-3">
          {story.steps.map((s, i) => (
            <li key={i} className="p-4 bg-slate-950 border border-slate-800 rounded-2xl flex items-center gap-4 text-lg text-slate-100">
              <span aria-hidden="true" className="text-4xl">{s.symbol}</span> {s.text}
            </li>
          ))}
        </ol>
      ) : (
        <div className="bg-slate-950 border border-slate-800 rounded-3xl p-6 sm:p-10 text-center space-y-5" aria-live="polite">
          <p className="text-sm font-bold text-slate-400">Parte {step + 1} de {story.steps.length}</p>
          <p aria-hidden="true" className="text-7xl sm:text-8xl">{story.steps[step].symbol}</p>
          <p className="text-xl sm:text-2xl leading-relaxed text-slate-100 max-w-2xl mx-auto">{story.steps[step].text}</p>
        </div>
      )}

      <div className="flex flex-wrap justify-center gap-3">
        {!all && (
          <button type="button" disabled={step === 0} onClick={() => go(step - 1)} className={secondary}>
            <ArrowLeft className="w-5 h-5" /> Anterior
          </button>
        )}
        <button type="button" onClick={listen} className={secondary}>
          <Volume2 className="w-5 h-5" /> Ouvir
        </button>
        <button type="button" onClick={() => setAll(!all)} className={secondary}>
          <List className="w-5 h-5" /> {all ? "Ver uma parte por vez" : "Ver tudo junto"}
        </button>
        {!all && (
          <button type="button" onClick={() => (last ? onBack() : go(step + 1))} className="px-5 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-sm font-bold flex items-center gap-2">
            {last ? "Terminar" : "Próxima"} <ArrowRight className="w-5 h-5" />
          </button>
        )}
      </div>
      {silent && <p role="alert" className="text-center text-sm text-amber-300">Este navegador não lê em voz alta.</p>}
    </article>
  );
};

export const StoryLibrary: React.FC = () => {
  const [open, setOpen] = useState<SocialStory | null>(null);
  if (open) return <Reader key={open.id} story={open} onBack={() => setOpen(null)} />;
  return (
    <div className="space-y-8">
      {([["historia", "Histórias sociais", "Contam o que costuma acontecer em uma situação e o que eu posso fazer."], ["roteiro", "Roteiros passo a passo", "Tarefas do dia divididas em partes pequenas."]] as const).map(([kind, title, text]) => (
        <section key={kind} className="space-y-3">
          <div>
            <h2 className="text-lg font-bold text-slate-100">{title}</h2>
            <p className="text-sm text-slate-400">{text}</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {STORIES.filter((s) => s.kind === kind).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setOpen(s)}
                className="p-5 text-left bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-2xl space-y-2"
              >
                <span aria-hidden="true" className="block text-4xl">{s.symbol}</span>
                <span className="block text-base font-bold text-slate-100">{s.title}</span>
                <span className="block text-sm text-slate-400">{s.summary}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
};
