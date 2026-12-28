import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { accessRole, canAccess, DEPENDENT_OVERRIDES, homeModule, type AccessRole, type ModuleOverrides } from "../lib/access";
import { supabase } from "../lib/supabase";
import { useAccount } from "./AccountContext";
import { useCurrentUser } from "./AuthContext";

interface AccessContextType {
  role: AccessRole;
  overrides: ModuleOverrides;
  can: (moduleId: string) => boolean;
  home: string;
  /** Liga ou desliga um módulo para um perfil, para todo mundo. Lança erro se o servidor recusar. */
  setModule: (role: AccessRole, moduleId: string, enabled: boolean) => Promise<void>;
  resetModules: () => Promise<void>;
}

const AccessContext = createContext<AccessContextType | undefined>(undefined);

export const AccessProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { userProfile, isSuperAdmin, user, isOfflineMode } = useCurrentUser();
  const [overrides, setOverrides] = useState<ModuleOverrides>({});
  const { isDependent } = useAccount();
  const role = accessRole(userProfile, isSuperAdmin);

  useEffect(() => {
    if (isOfflineMode) return;
    let active = true;
    supabase
      .from("module_access")
      .select("role, module, enabled")
      .then(({ data, error }) => {
        if (error) console.warn("Módulos por perfil não carregados; vale a tabela padrão:", error.message);
        else if (active) setOverrides(Object.fromEntries(data.map((r) => [`${r.role}:${r.module}`, r.enabled])));
      });
    return () => {
      active = false;
    };
  }, [user?.id, isOfflineMode]);

  const setModule = useCallback(async (target: AccessRole, module: string, enabled: boolean) => {
    const { error } = await supabase
      .from("module_access")
      .upsert({ role: target, module, enabled, updated_at: new Date().toISOString() }, { onConflict: "role,module" });
    if (error) throw error;
    setOverrides((prev) => ({ ...prev, [`${target}:${module}`]: enabled }));
  }, []);

  const resetModules = useCallback(async () => {
    const { error } = await supabase.from("module_access").delete().neq("module", "");
    if (error) throw error;
    setOverrides({});
  }, []);

  // "Modo Cuidador", em Meu Perfil: a pessoa neurodivergente que também cuida de alguém.
  const alsoCaregiver = role === "pcd" && !isDependent && !!userProfile.caregiverMode;
  const rules = useMemo(() => (isDependent ? { ...overrides, ...DEPENDENT_OVERRIDES } : overrides), [overrides, isDependent]);

  const value = useMemo(
    () => ({
      role,
      overrides,
      can: (id: string) =>
        canAccess(role, id, rules) || (alsoCaregiver && id === "cuidador" && canAccess("cuidador", id, rules)),
      home: homeModule(role, rules),
      setModule,
      resetModules,
    }),
    [role, alsoCaregiver, overrides, rules, setModule, resetModules]
  );
  return <AccessContext.Provider value={value}>{children}</AccessContext.Provider>;
};

export function useAccess(): AccessContextType {
  const context = useContext(AccessContext);
  if (!context) throw new Error("useAccess deve ser utilizado dentro de um AccessProvider");
  return context;
}
