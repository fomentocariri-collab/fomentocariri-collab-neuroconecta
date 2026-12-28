import React, { useCallback, useEffect, useState } from "react";
import { ShieldCheck, X } from "lucide-react";
import { isAdult } from "../lib/age";
import { consentService, type CareConsent, type Dependent, type Relationship } from "../services/consentService";
import { ConsentTermBox, TERM_CLOSED, useConsentTerm } from "./ConsentTermBox";

const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString("pt-BR");
const reason = (e: unknown) => (e instanceof Error ? e.message : "Não foi possível concluir agora.");

const field = "w-full px-3.5 py-2.5 bg-slate-950 border border-slate-600 rounded-xl text-slate-100";
const primary = "px-4 py-2.5 bg-teal-700 hover:bg-teal-600 disabled:opacity-50 text-white rounded-xl text-sm font-bold";
const secondary = "px-4 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 rounded-xl text-sm font-semibold disabled:opacity-50";
const danger = "px-4 py-2.5 bg-rose-700 hover:bg-rose-600 text-white rounded-xl text-sm font-bold disabled:opacity-50";

const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({ label, hint, children }) => (
  <label className="block text-sm font-semibold space-y-1.5">
    <span>{label}</span>
    {children}
    {hint && <span className="block text-xs font-normal text-slate-300">{hint}</span>}
  </label>
);

const minorProblem = (birthDate: string) => {
  const adult = isAdult(birthDate);
  if (adult === null) return "Informe uma data de nascimento válida.";
  return adult ? "Quem tem 18 anos ou mais faz o próprio cadastro e decide por si." : "";
};

const NewDependentForm: React.FC<{ onDone: (message: string) => void; onCancel: () => void }> = ({ onDone, onCancel }) => {
  const { term, error: termError } = useConsentTerm("conta");
  const [form, setForm] = useState({ name: "", birthDate: "", email: "", password: "" });
  const [relationship, setRelationship] = useState<Relationship | "">("");
  const [declared, setDeclared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value });

  if (termError) return <p role="alert" className="text-sm text-rose-300">{termError}</p>;
  if (!term) return <p className="text-sm">Abrindo o termo...</p>;
  if (!term.usable) return <p className="text-sm text-slate-300">{TERM_CLOSED}</p>;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!relationship) return;
    const problem = minorProblem(form.birthDate) || (/\p{L}/u.test(form.password) && /\d/.test(form.password) ? "" : "Use letras e números na senha.");
    if (problem) return setError(problem);
    setBusy(true);
    setError("");
    try {
      await consentService.createDependent({ ...form, relationship, declared, termVersion: term.version });
      onDone(`Conta de ${form.name.trim()} criada. A entrada é com o e-mail ${form.email.trim()} e a senha que você definiu.`);
    } catch (err) {
      setError(reason(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <h3 className="text-base font-bold">Criar conta de criança ou adolescente</h3>
      <Field label="Nome ou apelido">
        <input required minLength={2} maxLength={120} value={form.name} onChange={set("name")} className={field} />
      </Field>
      <Field label="Data de nascimento" hint="Usamos para saber a faixa de idade e o dia em que faz 18 anos. A data não fica guardada.">
        <input required type="date" value={form.birthDate} onChange={set("birthDate")} className={field} />
      </Field>
      <Field label="E-mail para entrar" hint="Precisa ser diferente do seu.">
        <input required type="email" autoComplete="off" maxLength={254} value={form.email} onChange={set("email")} className={field} />
      </Field>
      <Field label="Senha" hint="De 10 a 72 caracteres, com letras e números. Você define e entrega.">
        <input required type="password" autoComplete="new-password" minLength={10} maxLength={72} value={form.password} onChange={set("password")} className={field} />
      </Field>
      <ConsentTermBox term={term} relationship={relationship} onRelationship={setRelationship} declared={declared} onDeclared={setDeclared} what="a criação desta conta" />
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primary}>{busy ? "Criando..." : "Autorizar e criar a conta"}</button>
        <button type="button" onClick={onCancel} className={secondary}>Cancelar</button>
      </div>
    </form>
  );
};

const CareForm: React.FC<{ onDone: (message: string) => void; onCancel: () => void }> = ({ onDone, onCancel }) => {
  const { term, error: termError } = useConsentTerm("atendimento");
  const [code, setCode] = useState("");
  const [invite, setInvite] = useState<{ professional_name: string; professional_register: string | null } | null>(null);
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [relationship, setRelationship] = useState<Relationship | "">("");
  const [declared, setDeclared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (termError) return <p role="alert" className="text-sm text-rose-300">{termError}</p>;
  if (!term) return <p className="text-sm">Abrindo o termo...</p>;
  if (!term.usable) return <p className="text-sm text-slate-300">{TERM_CLOSED}</p>;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const problem = invite ? minorProblem(birthDate) : "";
    if (problem) return setError(problem);
    setBusy(true);
    try {
      if (!invite) setInvite(await consentService.readInvite(code));
      else if (relationship) {
        await consentService.acceptInvite({ code, name: name.trim(), birthDate, relationship, declared, termVersion: term.version });
        return onDone(`Atendimento de ${name.trim()} com ${invite.professional_name} autorizado.`);
      }
    } catch (err) {
      setError(reason(err));
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <h3 className="text-base font-bold">Autorizar um atendimento</h3>
      {!invite ? (
        <Field label="Código que o profissional passou para você">
          <input required autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Ex.: 1A2B-3C4D-5E6F" className={`${field} uppercase tracking-widest`} />
        </Field>
      ) : (
        <>
          <p className="p-3 bg-slate-950 border border-slate-700 rounded-xl text-sm">
            Quem pede: <strong>{invite.professional_name}</strong>
            {invite.professional_register ? `, registro ${invite.professional_register}` : ""}. Se você não conhece este profissional, não autorize.
          </p>
          <Field label="Nome completo da criança ou do adolescente">
            <input required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} className={field} />
          </Field>
          <Field label="Data de nascimento" hint="Fica no prontuário, porque o atendimento precisa dela.">
            <input required type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} className={field} />
          </Field>
          <ConsentTermBox term={term} relationship={relationship} onRelationship={setRelationship} declared={declared} onDeclared={setDeclared} what="este atendimento" />
        </>
      )}
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primary}>{busy ? "Conferindo..." : invite ? "Autorizar o atendimento" : "Continuar"}</button>
        <button type="button" onClick={onCancel} className={secondary}>Cancelar</button>
      </div>
    </form>
  );
};

type Asking = { kind: "revoke" | "password" | "care"; id: string } | null;

/** "Crianças e adolescentes": o responsável cria, acompanha e encerra; e autoriza atendimentos. */
export const DependentsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [dependents, setDependents] = useState<Dependent[] | null>(null);
  const [care, setCare] = useState<CareConsent[]>([]);
  const [view, setView] = useState<"list" | "new" | "care">("list");
  const [asking, setAsking] = useState<Asking>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [d, c] = await Promise.all([consentService.dependents(), consentService.careConsents()]);
      setDependents(d);
      setCare(c);
    } catch (e) {
      setError(reason(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const act = async (action: () => Promise<void>, done: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(done);
      setAsking(null);
      setPassword("");
      await load();
    } catch (e) {
      setError(reason(e));
    }
    setBusy(false);
  };

  const finish = (message: string) => {
    setView("list");
    setNotice(message);
    void load();
  };
  const go = (next: "new" | "care") => {
    setView(next);
    setNotice("");
    setError("");
  };
  const ask = (next: Asking) => {
    setAsking(next);
    setPassword("");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dependents-title"
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        className="w-full max-w-2xl max-h-[92vh] flex flex-col bg-slate-900 border border-slate-700 text-slate-100 rounded-2xl overflow-hidden"
      >
        <div className="p-5 border-b border-slate-800 flex items-start justify-between gap-3">
          <div>
            <h2 id="dependents-title" className="text-lg font-bold flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-teal-400" /> Crianças e adolescentes
            </h2>
            <p className="text-sm text-slate-300 mt-1">Dados de menores de 18 anos só entram no app com a sua autorização.</p>
          </div>
          <button autoFocus onClick={onClose} aria-label="Fechar" className="p-2 rounded-xl hover:bg-slate-800"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-5 overflow-y-auto space-y-6">
          {notice && <p role="status" className="p-3 bg-emerald-950 border border-emerald-700 rounded-xl text-sm text-emerald-100">{notice}</p>}
          {error && <p role="alert" className="p-3 bg-rose-950 border border-rose-700 rounded-xl text-sm text-rose-200">{error}</p>}

          {view === "new" && <NewDependentForm onDone={finish} onCancel={() => setView("list")} />}
          {view === "care" && <CareForm onDone={finish} onCancel={() => setView("list")} />}

          {view === "list" && (
            <>
              <section className="space-y-3">
                <h3 className="text-base font-bold">Contas que você acompanha</h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  A conta fica ligada à sua. Ela não usa a assistente de IA e não compartilha registros. Você vê se está em uso, mas não o conteúdo do diário.
                </p>
                {dependents?.length === 0 && <p className="text-sm">Nenhuma conta criada.</p>}
                {!dependents && !error && <p className="text-sm">Carregando...</p>}
                {dependents?.map((d) => (
                  <article key={d.id} className="p-4 bg-slate-950 border border-slate-700 rounded-xl space-y-3">
                    <div>
                      <p className="font-bold">{d.name} {d.paused && <span className="text-sm font-semibold text-amber-300">(pausada)</span>}</p>
                      <p className="text-sm text-slate-300 break-words">
                        {d.band === "child" ? "Criança" : "Adolescente"}, faz 18 anos em {day(d.adult_on)}. Entra com {d.email}.
                      </p>
                      <p className="text-sm text-slate-300">
                        {d.last_sign_in ? `Último acesso em ${day(d.last_sign_in)}` : "Ainda não entrou"}; {d.records === 1 ? "1 registro guardado" : `${d.records} registros guardados`}.
                      </p>
                    </div>
                    {asking?.id !== d.id ? (
                      <div className="flex flex-wrap gap-2">
                        <button disabled={busy} className={secondary} onClick={() => act(() => consentService.pause(d.id, !d.paused), d.paused ? `Conta de ${d.name} reativada.` : `Conta de ${d.name} pausada.`)}>
                          {d.paused ? "Reativar" : "Pausar"}
                        </button>
                        <button className={secondary} onClick={() => ask({ kind: "password", id: d.id })}>Trocar senha</button>
                        <button className={secondary} onClick={() => ask({ kind: "revoke", id: d.id })}>Retirar autorização</button>
                      </div>
                    ) : asking.kind === "password" ? (
                      <form
                        className="space-y-3"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!/\p{L}/u.test(password) || !/\d/.test(password)) return setError("Use letras e números na senha.");
                          void act(() => consentService.setPassword(d.id, password), `Senha de ${d.name} trocada.`);
                        }}
                      >
                        <Field label="Nova senha" hint="De 10 a 72 caracteres, com letras e números.">
                          <input required autoFocus type="password" autoComplete="new-password" minLength={10} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
                        </Field>
                        <div className="flex flex-wrap gap-2">
                          <button type="submit" disabled={busy} className={primary}>Salvar senha</button>
                          <button type="button" className={secondary} onClick={() => ask(null)}>Cancelar</button>
                        </div>
                      </form>
                    ) : (
                      <div className="space-y-3">
                        <p className="text-sm leading-relaxed">
                          A conta de {d.name} e todos os registros dela serão <strong>apagados para sempre</strong>. Para só impedir o acesso por um tempo, use Pausar.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button disabled={busy} className={danger} onClick={() => act(() => consentService.revokeDependent(d.id), `Autorização retirada. A conta de ${d.name} foi apagada.`)}>
                            Retirar e apagar tudo
                          </button>
                          <button className={secondary} onClick={() => ask(null)}>Cancelar</button>
                        </div>
                      </div>
                    )}
                  </article>
                ))}
                <button className={primary} onClick={() => go("new")}>Criar conta</button>
              </section>

              <section className="space-y-3 pt-5 border-t border-slate-800">
                <h3 className="text-base font-bold">Atendimentos autorizados</h3>
                <p className="text-sm text-slate-300 leading-relaxed">Um profissional só registra o atendimento de um menor depois que você autoriza com o código dele.</p>
                {care.map((c) => (
                  <article key={c.id} className="p-4 bg-slate-950 border border-slate-700 rounded-xl space-y-3">
                    <p className="text-sm">
                      <strong>{c.person_name}</strong> com {c.professional_name}, autorizado em {day(c.accepted_at)}
                      {c.revoked_at ? ` e retirado em ${day(c.revoked_at)}.` : "."}
                    </p>
                    {!c.revoked_at && (asking?.id === c.id ? (
                      <div className="space-y-3">
                        <p className="text-sm leading-relaxed">O profissional não poderá registrar mais nada. O que já foi registrado continua no prontuário, pelo prazo que a lei exige.</p>
                        <div className="flex flex-wrap gap-2">
                          <button disabled={busy} className={danger} onClick={() => act(() => consentService.revokeCare(c.id), "Autorização do atendimento retirada.")}>Retirar autorização</button>
                          <button className={secondary} onClick={() => ask(null)}>Cancelar</button>
                        </div>
                      </div>
                    ) : (
                      <button className={secondary} onClick={() => ask({ kind: "care", id: c.id })}>Retirar autorização</button>
                    ))}
                  </article>
                ))}
                <button className={primary} onClick={() => go("care")}>Autorizar com código</button>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
