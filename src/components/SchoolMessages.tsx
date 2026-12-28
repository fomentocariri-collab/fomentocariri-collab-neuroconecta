import React, { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw, Send } from "lucide-react";
import { useAccess } from "../contexts/AccessContext";
import { useCurrentUser } from "../contexts/AuthContext";
import { schoolMessages } from "../services/schoolMessages";
import type { SchoolChannel, SchoolFamilyMessage, SchoolFamilyNoteType } from "../types";
import { AboutPersonFields, type About } from "./AboutPersonFields";

const NOTE_LABEL: Record<SchoolFamilyNoteType, string> = {
  ROUTINE_UPDATE: "Rotina",
  SCHOOL_NOTE: "Nota da escola",
  FAMILY_NOTE: "Nota da família",
  ACCOMMODATION_REQUEST: "Pedido de adaptação",
  ACCOMMODATION_FEEDBACK: "Retorno sobre adaptação",
  SUPPORT_STRATEGY: "O que ajuda",
  MEETING_NOTE: "Reunião",
};

const SUGGESTIONS = [
  "Pausa sensorial após momento de ruído",
  "Boa resposta com passo a passo ilustrado",
  "Precisa de aviso 5 minutos antes de mudar de atividade",
  "Bateria social baixa hoje; preferiu apoio individual",
];

const field = "w-full px-3 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm font-normal text-slate-100 placeholder:text-slate-500";
const button = "px-4 py-2.5 bg-teal-600 hover:bg-teal-500 disabled:opacity-60 text-white text-sm font-bold rounded-xl transition";
const errorText = (e: unknown) => (e instanceof Error ? e.message : "Não foi possível concluir.");
const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
/** Quem está do outro lado da conversa. */
const otherSide = (c: SchoolChannel) => (c.mine ? c.schoolName : c.familyName);

const NewChannelForm: React.FC<{ onDone: (id: string) => void; onCancel: () => void }> = ({ onDone, onCancel }) => {
  const [about, setAbout] = useState<About>("minor");
  const [authorized, setAuthorized] = useState(false);
  const [personName, setPersonName] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [schoolEmail, setSchoolEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onDone((await schoolMessages.open({ personName, about, authorized, schoolName, schoolEmail })).id);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="p-4 bg-slate-950 border border-slate-800 rounded-2xl space-y-4">
      <h3 className="font-bold text-slate-100">Nova conversa com a escola</h3>
      <AboutPersonFields
        about={about}
        authorized={authorized}
        onChange={(a, ok) => {
          setAbout(a);
          setAuthorized(ok);
        }}
      />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="space-y-1 text-xs font-bold text-slate-300">
          <span>Nome do aluno ou da aluna</span>
          <input required maxLength={120} value={personName} onChange={(e) => setPersonName(e.target.value)} className={field} />
        </label>
        <label className="space-y-1 text-xs font-bold text-slate-300">
          <span>Professor(a) ou escola</span>
          <input required maxLength={200} value={schoolName} onChange={(e) => setSchoolName(e.target.value)} className={field} />
        </label>
        <label className="space-y-1 text-xs font-bold text-slate-300">
          <span>E-mail da conta da escola no app</span>
          <input required type="email" value={schoolEmail} onChange={(e) => setSchoolEmail(e.target.value)} className={field} />
        </label>
      </div>
      <p className="text-xs text-slate-400">
        Confira o e-mail com a escola: só essa conta poderá ler e responder. O app não envia e-mail; combine com a escola de entrar aqui.
      </p>
      {error && <p role="alert" className="text-sm font-semibold text-rose-300">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="px-4 py-2.5 bg-slate-800 text-slate-200 text-sm font-bold rounded-xl">Cancelar</button>
        <button type="submit" disabled={busy} className={button}>Abrir conversa</button>
      </div>
    </form>
  );
};

export const SchoolMessages: React.FC = () => {
  const { user, userProfile, isOfflineMode } = useCurrentUser();
  const { role } = useAccess();
  // Quem abre é a família: os dados são dela ou de quem ela responde.
  const isSchool = role === "cuidador_educador" || role === "psicologo" || role === "profissional_apoio";
  const [channels, setChannels] = useState<SchoolChannel[] | null>(null);
  const [selected, setSelected] = useState("");
  const [messages, setMessages] = useState<SchoolFamilyMessage[]>([]);
  const [creating, setCreating] = useState(false);
  const [type, setType] = useState<SchoolFamilyNoteType>("ROUTINE_UPDATE");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const channel = channels?.find((c) => c.id === selected);
  const signedIn = !!user && !isOfflineMode;

  const refresh = useCallback(async (keep?: string) => {
    try {
      const list = (await schoolMessages.channels()).sort((a, b) => b.lastAt.localeCompare(a.lastAt));
      setChannels(list);
      setSelected((now) => keep ?? (list.some((c) => c.id === now) ? now : list.find((c) => c.status === "active")?.id ?? list[0]?.id ?? ""));
      setError("");
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  useEffect(() => {
    if (signedIn) refresh();
  }, [signedIn, refresh]);

  const loadMessages = useCallback(async (id: string) => {
    const list = await schoolMessages.list(id);
    setMessages(list);
    await schoolMessages.markRead(id);
    setChannels((prev) => prev?.map((c) => (c.id === id ? { ...c, unread: 0 } : c)) ?? prev);
  }, []);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    setMessages([]);
    setContent("");
    const load = () => loadMessages(selected).catch((e) => active && setError(errorText(e)));
    load();
    window.addEventListener("focus", load);
    return () => {
      active = false;
      window.removeEventListener("focus", load);
    };
  }, [selected, loadMessages]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || !channel) return;
    setBusy(true);
    try {
      const sent = await schoolMessages.send(channel.id, type, content.trim());
      setMessages((prev) => [sent, ...prev]);
      setContent("");
      setError("");
    } catch (err) {
      setError(`O recado não foi enviado. ${errorText(err)} O texto continua aqui.`);
    }
    setBusy(false);
  };

  const close = async () => {
    if (!channel || !confirm(`Encerrar a conversa com ${otherSide(channel)}? Ninguém poderá mandar novos recados nela.`)) return;
    try {
      await schoolMessages.close(channel.id);
      setMessages([]);
      await refresh();
    } catch (err) {
      setError(`A conversa continua aberta. ${errorText(err)}`);
    }
  };

  return (
    <section className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-8 space-y-6 animate-fadeIn">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-slate-100">Recados entre família e escola</h2>
          <p className="text-sm text-slate-400">Cada conversa é sobre uma pessoa e só as duas contas indicadas leem. Nada sai do app.</p>
        </div>
        {signedIn && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => (selected ? refresh().then(() => loadMessages(selected)).catch((e) => setError(errorText(e))) : refresh())}
              aria-label="Atualizar recados"
              className="p-2.5 bg-slate-800 text-slate-200 rounded-xl border border-slate-700"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            {!isSchool && !creating && (
              <button type="button" onClick={() => setCreating(true)} className={`${button} flex items-center gap-1.5`}>
                <Plus className="w-4 h-4" /> Nova conversa
              </button>
            )}
          </div>
        )}
      </div>

      {!signedIn && <p className="text-sm text-slate-300">Entre com a sua conta para trocar recados.</p>}
      {error && <p role="alert" className="p-3 rounded-xl border border-rose-700 bg-rose-950 text-sm font-semibold text-rose-200">{error}</p>}

      {creating && (
        <NewChannelForm
          onCancel={() => setCreating(false)}
          onDone={(id) => {
            setCreating(false);
            refresh(id);
          }}
        />
      )}

      {signedIn && channels?.length === 0 && !creating && (
        <div className="p-6 rounded-2xl border border-slate-800 bg-slate-950 text-sm text-slate-300 space-y-1">
          <p className="font-bold text-slate-100">Nenhuma conversa ainda.</p>
          {isSchool ? (
            <p>
              Quem abre a conversa é a família. Informe a ela o e-mail da sua conta: <strong>{user?.email || userProfile.email}</strong>. Os recados aparecem aqui.
            </p>
          ) : (
            <p>Toque em Nova conversa e informe o e-mail da conta da escola no app.</p>
          )}
        </div>
      )}

      {!!channels?.length && (
        <div className="grid grid-cols-1 lg:grid-cols-[16rem_1fr] gap-5">
          <ul className="space-y-2" aria-label="Conversas">
            {channels.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setSelected(c.id)}
                  aria-current={c.id === selected}
                  className={`w-full text-left p-3 rounded-xl border transition ${
                    c.id === selected ? "bg-teal-950 border-teal-600" : "bg-slate-950 border-slate-800 hover:border-slate-600"
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <strong className="text-sm text-slate-100">{c.personName}</strong>
                    {c.unread > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-teal-600 text-white text-xs font-bold">
                        {c.unread} {c.unread === 1 ? "novo" : "novos"}
                      </span>
                    )}
                  </span>
                  <span className="block text-xs text-slate-300">com {otherSide(c)}</span>
                  {c.status !== "active" && <span className="block text-xs font-semibold text-slate-400">Encerrada</span>}
                </button>
              </li>
            ))}
          </ul>

          {channel && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-300">
                <span>
                  Sobre <strong className="text-slate-100">{channel.personName}</strong>, com {otherSide(channel)}
                  {channel.schoolEmail && ` (${channel.schoolEmail})`}
                </span>
                {channel.status === "active" && (
                  <button type="button" onClick={close} className="px-3 py-1.5 rounded-lg border border-rose-800 bg-rose-950 text-rose-300 text-xs font-bold">
                    Encerrar conversa
                  </button>
                )}
              </div>

              {channel.status === "active" && (
                <form onSubmit={send} className="p-4 bg-slate-950 border border-slate-800 rounded-2xl space-y-3">
                  <label className="block space-y-1 text-xs font-bold text-slate-300">
                    <span>Assunto</span>
                    <select value={type} onChange={(e) => setType(e.target.value as SchoolFamilyNoteType)} className={field}>
                      {Object.entries(NOTE_LABEL)
                        .filter(([key]) => key !== (channel.mine ? "SCHOOL_NOTE" : "FAMILY_NOTE"))
                        .map(([key, label]) => (
                          <option key={key} value={key}>{label}</option>
                        ))}
                    </select>
                  </label>
                  <label className="block space-y-1 text-xs font-bold text-slate-300">
                    <span>Recado. Conte o que aconteceu, sem rótulos nem culpa.</span>
                    <textarea
                      rows={3}
                      required
                      maxLength={5000}
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                      placeholder={
                        channel.mine
                          ? "Ex.: dormiu pouco esta noite. Pode precisar de mais pausas hoje."
                          : "Ex.: o barulho do pátio incomodou. Usou o fone e voltou para a aula."
                      }
                      className={field}
                    />
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setContent((prev) => (prev ? `${prev} ${s}.` : `${s}.`))}
                        className="px-2 py-1 bg-slate-900 hover:bg-slate-800 text-teal-300 text-xs font-medium rounded-lg border border-slate-800"
                      >
                        + {s}
                      </button>
                    ))}
                  </div>
                  <div className="flex justify-end">
                    <button type="submit" disabled={busy} className={`${button} flex items-center gap-1.5`}>
                      <Send className="w-4 h-4" /> Enviar recado
                    </button>
                  </div>
                </form>
              )}

              {messages.length === 0 && <p className="p-5 text-center text-sm text-slate-400 bg-slate-950 rounded-2xl border border-slate-800">Nenhum recado nesta conversa.</p>}
              {messages.map((m) => {
                const fromMe = (m.authorContext === "familia") === channel.mine;
                return (
                  <article key={m.id} className={`p-4 rounded-2xl border bg-slate-950 ${m.authorContext === "escola" ? "border-cyan-800" : "border-amber-800"}`}>
                    <header className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <strong className="text-sm text-slate-100">{m.authorContext === "escola" ? "🏫" : "🏠"} {m.authorName}</strong>
                      <span>{NOTE_LABEL[m.type] ?? "Recado"}</span>
                      <span>{when(m.createdAt)}</span>
                      {fromMe && <span>{m.readByOtherContext ? "Lido" : "Ainda não lido"}</span>}
                    </header>
                    <p className="mt-2 text-sm text-slate-200 whitespace-pre-wrap break-words">{m.content}</p>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
