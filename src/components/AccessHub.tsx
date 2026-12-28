import React, { useCallback, useEffect, useState } from "react";
import { Check, Lock, RefreshCw, RotateCcw, Search, ShieldCheck, Users } from "lucide-react";
import { useAccess } from "../contexts/AccessContext";
import { useCurrentUser } from "../contexts/AuthContext";
import { APPROVAL_ROLES, canAccess, FREE_ROLES, MODULES, normalizeRole, ROLE_INFO, type AccessRole } from "../lib/access";
import { supabase } from "../lib/supabase";

interface ListedUser {
  id: string;
  email: string;
  name: string;
  role: string;
  requested_role: string | null;
  register_number: string | null;
  created_at: string;
}

const COLUMNS: AccessRole[] = ["pcd", "cuidador_familiar", "cuidador", "cuidador_educador", "psicologo", "profissional_apoio", "admin", "visitante"];

const errorText = (err: unknown) =>
  (err as { message?: string })?.message || "Não foi possível concluir. Nada foi alterado.";

export const AccessHub: React.FC = () => {
  const { user } = useCurrentUser();
  const { role: myRole, overrides, setModule, resetModules } = useAccess();
  const [section, setSection] = useState<"pessoas" | "modulos">("pessoas");
  const [users, setUsers] = useState<ListedUser[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc("admin_list_users");
    if (error) setNotice({ text: errorText(error), error: true });
    else setUsers(data as ListedUser[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (key: string, action: () => Promise<void>, done: string) => {
    setBusy(key);
    setNotice(null);
    try {
      await action();
      setNotice({ text: done });
    } catch (err) {
      setNotice({ text: errorText(err), error: true });
    } finally {
      setBusy(null);
    }
  };

  const changeRole = (target: ListedUser, role: AccessRole) =>
    run(
      target.id,
      async () => {
        const { error } = await supabase.rpc("admin_set_role", { target: target.id, new_role: role });
        if (error) throw error;
        await load();
      },
      `${target.name}: perfil ${ROLE_INFO[role].label}. Vale quando a pessoa entrar de novo ou recarregar a página.`
    );

  const assignable = [...FREE_ROLES, ...APPROVAL_ROLES, ...(myRole === "superadmin" ? (["admin"] as const) : [])];
  const term = search.trim().toLowerCase();
  const shown = users.filter((u) => !term || `${u.name} ${u.email}`.toLowerCase().includes(term));
  const pending = users.filter((u) => u.requested_role).length;

  const tab = (id: typeof section, label: string) => (
    <button
      type="button"
      aria-pressed={section === id}
      onClick={() => setSection(id)}
      className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
        section === id ? "bg-teal-600 text-white border-teal-500" : "bg-slate-900 border-slate-700 text-slate-300 hover:text-white"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="max-w-6xl mx-auto space-y-5 text-slate-100">
      <div className="p-5 bg-slate-900 border border-slate-800 rounded-2xl flex items-start gap-3">
        <ShieldCheck className="w-6 h-6 text-teal-400 shrink-0 mt-0.5" />
        <div>
          <h2 className="text-lg font-bold">Usuários & Acessos</h2>
          <p className="text-xs text-slate-300 mt-1">
            Aprove perfis profissionais e escolha os módulos de cada perfil. Diagnóstico, diário e prontuários não aparecem aqui.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {tab("pessoas", pending ? `Pessoas (${pending} aguardando)` : "Pessoas")}
        {tab("modulos", "Módulos por perfil")}
      </div>

      {notice && (
        <p
          role="status"
          className={`p-3 rounded-xl border text-xs ${
            notice.error ? "bg-rose-950 border-rose-800 text-rose-200" : "bg-emerald-950 border-emerald-800 text-emerald-200"
          }`}
        >
          {notice.text}
        </p>
      )}

      {section === "pessoas" && (
        <div className="space-y-3">
          <div className="flex gap-2">
            <label className="flex-1 flex items-center gap-2 px-3 bg-slate-900 border border-slate-700 rounded-xl">
              <Search className="w-4 h-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nome ou e-mail"
                aria-label="Buscar por nome ou e-mail"
                className="flex-1 min-w-0 py-2.5 bg-transparent text-xs text-slate-100 placeholder-slate-400 focus:outline-none"
              />
            </label>
            <button
              type="button"
              onClick={() => void load()}
              aria-label="Atualizar lista"
              className="px-3 bg-slate-900 border border-slate-700 rounded-xl text-slate-300 hover:text-white"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>

          {!loading && shown.length === 0 && (
            <p className="p-8 text-center text-xs text-slate-300 bg-slate-900 border border-slate-800 rounded-2xl">
              <Users className="w-6 h-6 mx-auto mb-2 text-slate-400" />
              {term ? "Ninguém encontrado com essa busca." : "Nenhum usuário para mostrar."}
            </p>
          )}

          {shown.map((u) => {
            const role = normalizeRole(u.role);
            const requested = u.requested_role ? normalizeRole(u.requested_role) : null;
            const fixed = u.id === user?.id || role === "superadmin" || (role === "admin" && myRole !== "superadmin");
            return (
              <div key={u.id} className="p-4 bg-slate-900 border border-slate-800 rounded-2xl flex flex-wrap items-center gap-3">
                <div className="flex-1 min-w-[200px]">
                  <p className="text-sm font-bold break-words">{u.name}</p>
                  <p className="text-xs text-slate-300 break-all">{u.email}</p>
                  {u.register_number && <p className="text-xs text-slate-300 mt-0.5">Registro informado: {u.register_number}</p>}
                </div>
                {requested && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-amber-300">Pediu: {ROLE_INFO[requested].label}</span>
                    <button
                      type="button"
                      disabled={busy !== null || fixed}
                      onClick={() => changeRole(u, requested)}
                      className="px-3 py-2 bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white font-bold rounded-xl"
                    >
                      Aprovar
                    </button>
                    <button
                      type="button"
                      disabled={busy !== null || fixed}
                      onClick={() => changeRole(u, role)}
                      className="px-3 py-2 border border-slate-600 hover:border-slate-400 disabled:opacity-50 text-slate-200 font-bold rounded-xl"
                    >
                      Recusar
                    </button>
                  </div>
                )}
                {fixed ? (
                  <span className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${ROLE_INFO[role].badge}`}>
                    {ROLE_INFO[role].label}
                  </span>
                ) : (
                  <select
                    value={role}
                    disabled={busy !== null}
                    aria-label={`Perfil de ${u.name}`}
                    onChange={(e) => changeRole(u, e.target.value as AccessRole)}
                    className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100"
                  >
                    {assignable.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_INFO[r].label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            );
          })}
        </div>
      )}

      {section === "modulos" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-300">
              Clique para ligar ou desligar. Vale para todos na próxima vez que abrirem o app. O superadmin sempre vê tudo.
            </p>
            <button
              type="button"
              disabled={busy !== null || Object.keys(overrides).length === 0}
              onClick={() => run("reset", resetModules, "Módulos de volta ao padrão.")}
              className="px-3 py-2 flex items-center gap-1.5 border border-slate-600 rounded-xl text-xs font-bold text-slate-200 disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Voltar ao padrão
            </button>
          </div>
          <div className="overflow-x-auto bg-slate-900 border border-slate-800 rounded-2xl">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-800">
                  <th scope="col" className="p-3 text-left font-bold sticky left-0 bg-slate-900">Módulo</th>
                  {COLUMNS.map((c) => (
                    <th key={c} scope="col" className="p-2 font-bold text-slate-200 min-w-[84px]">{ROLE_INFO[c].label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MODULES.map((m) => (
                  <tr key={m.id} className="border-b border-slate-800/60 last:border-0">
                    <th scope="row" className="p-3 text-left font-semibold sticky left-0 bg-slate-900 min-w-[170px]">
                      {m.label}
                      {m.locked && <Lock className="inline w-3 h-3 ml-1.5 text-slate-400" aria-label="fixo por segurança" />}
                    </th>
                    {COLUMNS.map((c) => {
                      const on = canAccess(c, m.id, overrides);
                      const key = `${c}:${m.id}`;
                      return (
                        <td key={c} className="p-2 text-center">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={on}
                            aria-label={`${m.label} para ${ROLE_INFO[c].label}`}
                            disabled={m.locked || busy !== null}
                            onClick={() =>
                              run(key, () => setModule(c, m.id, !on), `${m.label} ${on ? "desligado" : "ligado"} para ${ROLE_INFO[c].label}.`)
                            }
                            className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition ${
                              on ? "bg-teal-600 border-teal-500 text-white" : "bg-slate-950 border-slate-600 text-slate-400"
                            } ${m.locked ? "opacity-50 cursor-not-allowed" : "hover:border-teal-300"}`}
                          >
                            {on ? <Check className="w-4 h-4" /> : <span aria-hidden="true">–</span>}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-300">
            Os módulos com cadeado são fixos: envolvem prontuário ou administração do sistema.
          </p>
        </div>
      )}
    </div>
  );
};
