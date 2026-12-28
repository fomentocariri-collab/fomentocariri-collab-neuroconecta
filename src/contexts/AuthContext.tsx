import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import type { User, Session } from "@supabase/supabase-js";
import { supabase, getSupabaseProjectRef, getSupabaseConfig } from "../lib/supabase";
import { UserProfile, UserRole } from "../types";
import { auditService } from "../services/auditService";
import { dataSyncService } from "../services/dataSyncService";
import { handOffToOpener, readAuthCallback } from "../utils/authCallback";
import { FREE_ROLES, localRole, normalizeRole } from "../lib/access";
import { claimDevice, clearAuthTokens, GUEST, purgeDeviceData } from "../utils/deviceData";
import { LogoutDialog, type LogoutChoice } from "../components/LogoutDialog";

export interface AuthContextType {
  user: User | null;
  userProfile: UserProfile;
  canonicalUserId: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isSuperAdmin: boolean;
  isOfflineMode: boolean;
  signIn: (email: string, pass: string) => Promise<{ error?: string; user?: User; offline?: boolean }>;
  signUp: (email: string, pass: string, initialProfile: Partial<UserProfile>) => Promise<{ error?: string; user?: User; offline?: boolean }>;
  signInWithGoogle: () => Promise<{ error?: string; details?: string; providerDisabled?: boolean; popupBlocked?: boolean; authUrl?: string }>;
  /** Abre uma conta local, sem senha. Só por escolha explícita da pessoa. */
  signInLocal: (email: string, initialProfile?: Partial<UserProfile>) => Promise<{ user: User }>;
  /** Pergunta o que fazer com os dados do aparelho. Devolve false se a pessoa cancelar. */
  signOut: () => Promise<boolean>;
  updateProfile: (profile: Partial<UserProfile>) => Promise<{ error?: string }>;
  refreshSession: () => Promise<void>;
}

export function isNetworkOrDnsError(err: any): boolean {
  if (!err) return false;
  const msg = (err?.message || err?.error_description || String(err)).toLowerCase();
  return (
    msg.includes("networkerror") ||
    msg.includes("failed to fetch") ||
    msg.includes("load failed") ||
    msg.includes("network request failed") ||
    msg.includes("could not resolve") ||
    msg.includes("enotfound") ||
    msg.includes("abort") ||
    msg.includes("timeout") ||
    msg.includes("cors")
  );
}

const LOCAL_ACCOUNTS_KEY = "neuroconecta_account_uuid_map";
const NO_CONNECTION =
  "Sem conexão com o servidor de contas, então não foi possível conferir sua senha. Tente de novo ou use o modo local deste aparelho.";

function readLocalAccounts(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_ACCOUNTS_KEY) || "{}");
  } catch {
    return {};
  }
}

function getOrCreateLocalId(email: string): string {
  const accounts = readLocalAccounts();
  if (!accounts[email]) {
    accounts[email] = crypto.randomUUID();
    localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
  }
  return accounts[email];
}

/** Sem a confirmação do servidor valem só os perfis livres; os outros dependem de aprovação. */
const unverifiedRole = (role: unknown): UserRole => {
  const known = normalizeRole(role);
  return FREE_ROLES.includes(known) ? known : "visitante";
};

const withoutAdmin = (profile: UserProfile): UserProfile => ({
  ...profile,
  userRole: unverifiedRole(profile.userRole),
  requestedRole: undefined,
  isSuperAdmin: false,
});

/**
 * Identificação usada nos registros. A conta de dependente usa o id: o e-mail foi digitado pelo
 * responsável e o servidor não o aceita como identidade. app_metadata só o servidor grava.
 */
const recordIdentity = (user: User) => (user.app_metadata?.dependent ? user.id : user.email);

/** Conta que existe só neste aparelho, sem senha e sem acesso ao servidor. */
const localUser = (profile: UserProfile): User => ({
  id: profile.id!,
  app_metadata: { provider: "local_offline" },
  user_metadata: { preferred_name: profile.preferredName, user_role: profile.userRole },
  aud: "local",
  created_at: profile.createdAt || new Date().toISOString(),
  email: profile.email,
});

const defaultGuestProfile: UserProfile = {
  id: undefined,
  email: undefined,
  preferredName: "Visitante",
  pronouns: "não informado",
  diagnosisStatus: "nao_informado",
  supportLevel: "nao_especificado",
  currentFocus: "geral",
  emergencyContacts: [],
  lowStimulationMode: false,
  caregiverMode: false,
  notificationsEnabled: true,
  onboardingCompleted: true,
  isGuest: true,
  isSuperAdmin: false,
  userRole: "visitante",
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile>(defaultGuestProfile);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isOfflineMode, setIsOfflineMode] = useState<boolean>(false);
  const [answerLogout, setAnswerLogout] = useState<((choice: LogoutChoice) => void) | null>(null);

  // Loads profile from public.profiles table or creates it if absent
  const fetchOrCreateProfile = useCallback(async (authUser: User): Promise<UserProfile> => {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", authUser.id)
        .maybeSingle();

      // Sem isto, uma falha de leitura seguiria para o upsert abaixo e trocaria o perfil real pelo padrão.
      if (error) throw error;

      if (data) {
        const loadedProfile: UserProfile = {
          id: authUser.id,
          email: recordIdentity(authUser),
          preferredName: data.preferred_name || authUser.user_metadata?.preferred_name || authUser.email?.split("@")[0] || "Usuário",
          pronouns: data.pronouns || "não informado",
          birthDate: data.birth_date,
          userRole: data.user_role || "visitante",
          requestedRole: data.requested_role || undefined,
          professionalRoleType: data.professional_role_type,
          professionalRegisterNumber: data.professional_register_number,
          diagnosisStatus: data.diagnosis_status || "nao_informado",
          supportLevel: data.support_level || "nao_especificado",
          currentFocus: data.current_focus || "geral",
          emergencyContacts: data.emergency_contacts || [],
          lowStimulationMode: !!data.low_stimulation_mode,
          caregiverMode: !!data.caregiver_mode,
          notificationsEnabled: data.notifications_enabled !== false,
          onboardingCompleted: true,
          createdAt: data.created_at || authUser.created_at,
          isGuest: false,
          isSuperAdmin: !!data.is_super_admin,
          hiddenModules: data.hidden_modules || [],
        };

        // Cache locally for instant UI responsiveness
        localStorage.setItem(`neuroconecta_profile_${authUser.id}`, JSON.stringify(loadedProfile));
        localStorage.setItem("neuroconecta_active_user_id", authUser.id);
        return loadedProfile;
      }

      // If not found in remote database, create it idempotently
      const initialName = authUser.user_metadata?.preferred_name || authUser.user_metadata?.full_name || authUser.email?.split("@")[0] || "Usuário";
      const requestedInitialRole = normalizeRole(authUser.user_metadata?.user_role);
      const initialRole = unverifiedRole(requestedInitialRole);

      const newProfilePayload = {
        id: authUser.id,
        display_name: authUser.email,
        preferred_name: initialName,
        pronouns: "não informado",
        user_role: requestedInitialRole,
        diagnosis_status: authUser.user_metadata?.diagnosis_status || "nao_informado",
        support_level: authUser.user_metadata?.support_level || "nao_especificado",
        current_focus: "geral",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      try {
        await supabase.from("profiles").upsert(newProfilePayload, { onConflict: "id" });
        await auditService.log({
          actorUserId: authUser.id,
          action: "PROFILE_CREATED",
          entityType: "profiles",
          entityId: authUser.id,
          afterData: newProfilePayload,
        });
      } catch (insertErr) {
        console.warn("Aviso na criação remota de perfil:", insertErr);
      }

      const created: UserProfile = {
        id: authUser.id,
        email: recordIdentity(authUser),
        preferredName: initialName,
        pronouns: "não informado",
        userRole: initialRole,
        diagnosisStatus: (authUser.user_metadata?.diagnosis_status as any) || "nao_informado",
        supportLevel: authUser.user_metadata?.support_level || "nao_especificado",
        currentFocus: "geral",
        emergencyContacts: [],
        lowStimulationMode: false,
        onboardingCompleted: true,
        isGuest: false,
        isSuperAdmin: false,
      };

      localStorage.setItem(`neuroconecta_profile_${authUser.id}`, JSON.stringify(created));
      localStorage.setItem("neuroconecta_active_user_id", authUser.id);
      return created;
    } catch (e) {
      console.warn("Erro ao carregar perfil do Supabase:", e);
      // Resilient fallback to local profile cache
      const cached = localStorage.getItem(`neuroconecta_profile_${authUser.id}`);
      if (cached) {
        try {
          return withoutAdmin(JSON.parse(cached));
        } catch {}
      }

      return {
        id: authUser.id,
        email: recordIdentity(authUser),
        preferredName: authUser.email?.split("@")[0] || "Usuário",
        pronouns: "não informado",
        diagnosisStatus: "nao_informado",
        supportLevel: "nao_especificado",
        currentFocus: "geral",
        emergencyContacts: [],
        lowStimulationMode: false,
        onboardingCompleted: true,
        isGuest: false,
        isSuperAdmin: false,
        userRole: "visitante",
      };
    }
  }, []);

  // Sync and hydrate user data on login/session restore
  const handleSession = useCallback(async (session: Session | null) => {
    if (session?.user) {
      // Antes de qualquer tela ler o aparelho.
      claimDevice(localStorage, session.user.id);
      const profile = await fetchOrCreateProfile(session.user);
      setUserProfile(profile);
      setUser(session.user);

      // Perform cross-device sync & legacy migration in non-blocking background
      dataSyncService
        .migrateLegacyLocalData(session.user.id)
        .catch(console.warn);
      dataSyncService.pullRemoteUserData(session.user.id).catch(console.warn);
    } else {
      setUser(null);
      setUserProfile(defaultGuestProfile);
      localStorage.removeItem("neuroconecta_active_user_id");
    }
    setIsLoading(false);
  }, [fetchOrCreateProfile]);

  // Initial session check and auth listener
  useEffect(() => {
    let mounted = true;

    async function initAuth() {
      // 0. Verifica se há retorno de OAuth na URL corrente (?code= do PKCE ou hash com access_token)
      try {
        if (typeof window !== "undefined") {
          const urlParams = new URLSearchParams(window.location.search);
          const pkceCode = urlParams.get("code");
          const authError = urlParams.get("error_description") || urlParams.get("error");

          if (authError) {
            console.warn("Aviso de erro retornado pelo provedor OAuth:", authError);
          }

          if (pkceCode || authError) {
            // O código só vale uma vez: sai da URL para não ser reenviado ao recarregar.
            window.history.replaceState({}, document.title, window.location.pathname.replace(/^\/+/, "/")); // "//" seria lido como outro site
            if (handOffToOpener(window, { code: pkceCode, error: authError })) {
              setIsLoading(false);
              return;
            }
          }

          if (pkceCode) {
            console.log("Detectado código OAuth na URL, realizando troca PKCE canônica por sessão...");
            const { data: exchangeData, error: exchangeError } = await supabase.auth.exchangeCodeForSession(pkceCode);
            if (!exchangeError && exchangeData?.session && mounted) {
              setIsOfflineMode(false);
              await handleSession(exchangeData.session);
              return;
            }
          }
        }
      } catch (oauthErr) {
        console.warn("Aviso ao processar código OAuth na URL:", oauthErr);
      }

      // 1. Try remote Supabase session with a fast timeout
      try {
        const sessionPromise = supabase.auth.getSession();
        const timeoutPromise = new Promise<{ data: { session: null }; error: Error }>((_, reject) =>
          setTimeout(() => reject(new Error("Timeout ao buscar sessão remota")), 2500)
        );
        const res: any = await Promise.race([sessionPromise, timeoutPromise]);
        const session = res?.data?.session;

        if (session?.user && mounted) {
          setIsOfflineMode(false);
          await handleSession(session);
          return;
        }
      } catch (err) {
        console.warn("Aviso na recuperação de sessão remota Supabase (ativando modo local resiliente):", err);
      }

      // 2. Reabre só contas criadas neste aparelho. Uma conta do servidor sem sessão válida exige novo login.
      try {
        const activeUserId = localStorage.getItem("neuroconecta_active_user_id");
        const cached = activeUserId && localStorage.getItem(`neuroconecta_profile_${activeUserId}`);
        if (cached && Object.values(readLocalAccounts()).includes(activeUserId) && mounted) {
          const profile = withoutAdmin({ ...JSON.parse(cached), id: activeUserId });
          setUser(localUser(profile));
          setUserProfile(profile);
          setIsOfflineMode(true);
          setIsLoading(false);
          return;
        }
      } catch (e) {
        console.warn("Erro ao restaurar sessão local:", e);
      }

      if (mounted) {
        // A sessão venceu ou não respondeu: quem abrir agora não vê os registros de quem usava.
        claimDevice(localStorage, GUEST);
        setUser(null);
        setUserProfile(defaultGuestProfile);
        setIsLoading(false);
      }
    }

    initAuth();

    // Listener para mensagens da janela Popup de autenticação OAuth (postMessage)
    const handleAuthMessage = async (event: MessageEvent) => {
      const callback = readAuthCallback(event, window.location.origin);
      if (!callback) return;
      if ("error" in callback) {
        console.warn("Aviso retornado pelo callback OAuth:", callback.error);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      try {
        const { data, error } = await supabase.auth.exchangeCodeForSession(callback.code);
        if (error) throw error;
        if (data.session && mounted) {
          setIsOfflineMode(false);
          await handleSession(data.session);
        }
      } catch (err) {
        console.error("Falha na troca do código de login:", err);
        setIsLoading(false);
      }
    };

    window.addEventListener("message", handleAuthMessage);

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (mounted && session?.user) {
        setIsOfflineMode(false);
        await handleSession(session);
      }
    });

    return () => {
      mounted = false;
      window.removeEventListener("message", handleAuthMessage);
      subscription.unsubscribe();
    };
  }, [handleSession]);

  const signInLocal = async (email: string, initialProfile: Partial<UserProfile> = {}) => {
    const cleanEmail = email.trim().toLowerCase();
    const userId = getOrCreateLocalId(cleanEmail);
    claimDevice(localStorage, userId);

    let saved: Partial<UserProfile> | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(`neuroconecta_profile_${userId}`) || "null");
    } catch {
      console.warn("Perfil local ilegível; criando um novo.");
    }

    const profile = withoutAdmin({
      ...defaultGuestProfile,
      preferredName: cleanEmail.split("@")[0] || "Usuário",
      createdAt: new Date().toISOString(),
      ...(saved ?? initialProfile),
      id: userId,
      email: cleanEmail,
      isGuest: false,
    });

    localStorage.setItem(`neuroconecta_profile_${userId}`, JSON.stringify(profile));
    localStorage.setItem("neuroconecta_active_user_id", userId);
    localStorage.setItem("neuroconecta_user_profile", JSON.stringify(profile));

    const opened = localUser(profile);
    setUser(opened);
    setUserProfile(profile);
    setIsOfflineMode(true);
    setIsLoading(false);
    return { user: opened };
  };

  // Actions
  const signIn = async (email: string, pass: string) => {
    setIsLoading(true);
    const cleanEmail = email.trim().toLowerCase();

    try {
      const signInPromise = supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: pass,
      });

      // Guard with timeout so the user never hangs indefinitely
      const timeoutPromise = new Promise<any>((_, reject) =>
        setTimeout(() => reject(new Error("NetworkError when attempting to fetch resource.")), 3500)
      );

      const res: any = await Promise.race([signInPromise, timeoutPromise]);
      const { data, error } = res;

      if (error) {
        if (isNetworkOrDnsError(error)) {
          setIsLoading(false);
          return { error: NO_CONNECTION, offline: true };
        }
        setIsLoading(false);
        return { error: error.message };
      }

      if (data?.user) {
        setIsOfflineMode(false);
        await auditService.log({
          actorUserId: data.user.id,
          action: "LOGIN_SUCCESS",
          entityType: "auth.users",
          entityId: data.user.id,
          source: "AuthContext.signIn",
        });
        return { user: data.user };
      }

      setIsLoading(false);
      return { error: "Não foi possível entrar. Tente novamente." };
    } catch (err: any) {
      if (isNetworkOrDnsError(err)) {
        setIsLoading(false);
        return { error: NO_CONNECTION, offline: true };
      }
      setIsLoading(false);
      return { error: err.message || "Erro ao conectar." };
    }
  };

  const signUp = async (email: string, pass: string, initialProfile: Partial<UserProfile>) => {
    setIsLoading(true);
    const cleanEmail = email.trim().toLowerCase();

    try {
      const signUpPromise = supabase.auth.signUp({
        email: cleanEmail,
        password: pass,
        options: {
          data: {
            preferred_name: initialProfile.preferredName,
            user_role: normalizeRole(initialProfile.userRole),
            professional_role_type: initialProfile.professionalRoleType,
            // Só o registro de quem pede perfil profissional: no perfil pessoal o campo guarda a CIPTEA.
            professional_register_number: initialProfile.professionalRoleType ? initialProfile.professionalRegisterNumber : undefined,
            diagnosis_status: initialProfile.diagnosisStatus || "nao_informado",
            support_level: initialProfile.supportLevel || "nao_especificado",
          },
        },
      });

      const timeoutPromise = new Promise<any>((_, reject) =>
        setTimeout(() => reject(new Error("NetworkError when attempting to fetch resource.")), 3500)
      );

      const res: any = await Promise.race([signUpPromise, timeoutPromise]);
      const { data, error } = res;

      if (error) {
        if (isNetworkOrDnsError(error)) {
          setIsLoading(false);
          return { error: NO_CONNECTION, offline: true };
        }
        setIsLoading(false);
        return { error: error.message };
      }

      if (data?.user) {
        setIsOfflineMode(false);
        await auditService.log({
          actorUserId: data.user.id,
          action: "LOGIN_SUCCESS",
          entityType: "auth.users",
          entityId: data.user.id,
          source: "AuthContext.signUp",
        });
        return { user: data.user };
      }

      setIsLoading(false);
      return { error: "Não foi possível criar a conta. Tente novamente." };
    } catch (err: any) {
      if (isNetworkOrDnsError(err)) {
        setIsLoading(false);
        return { error: NO_CONNECTION, offline: true };
      }
      setIsLoading(false);
      return { error: err.message || "Erro ao cadastrar usuário." };
    }
  };

  const signInWithGoogle = async (): Promise<{ 
    error?: string; 
    details?: string; 
    providerDisabled?: boolean;
    popupBlocked?: boolean;
    authUrl?: string;
  }> => {
    setIsLoading(true);
    try {
      const config = getSupabaseConfig();
      const currentRef = getSupabaseProjectRef();

      // 1. Diagnóstico do status do endpoint e do provedor Google no Supabase
      try {
        // O servidor só consulta o projeto configurado nele; com projeto trocado no navegador, o teste não se aplica.
        const checkRes = config.isCustom ? null : await fetch("/api/auth/check-google-provider");
        if (checkRes?.ok) {
          const checkData = await checkRes.json();
          if (checkData.isDnsError) {
            setIsLoading(false);
            return {
              error: `O domínio do projeto Supabase (${currentRef}) não pôde ser resolvido.`,
              providerDisabled: true,
              details: `O host "${config.url}" não foi encontrado no DNS. Se você está utilizando um projeto Supabase próprio, configure a URL e chave anônima válidas no botão "Trocar Projeto".`,
            };
          }
          if (checkData.providerDisabled) {
            setIsLoading(false);
            return {
              error: "O provedor Google OAuth não está habilitado no painel do Supabase.",
              providerDisabled: true,
              details: `No seu projeto Supabase (${currentRef}), o login com Google precisa ser ativado em Authentication > Providers > Google, com o Client ID e Client Secret gerados no Google Cloud Console.`,
            };
          }
        }
      } catch (checkErr) {
        console.warn("Verificação prévia não bloqueante:", checkErr);
      }

      // 2. Define a rota canônica /auth/callback como destino do redirecionamento
      const callbackUrl = `${window.location.origin}/auth/callback`;

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: callbackUrl,
          skipBrowserRedirect: true,
          queryParams: {
            access_type: "offline",
            prompt: "select_account",
          },
        },
      });

      if (error) {
        setIsLoading(false);
        const isNotEnabled = (error.message || "").toLowerCase().includes("not enabled");
        return {
          error: error.message,
          providerDisabled: isNotEnabled,
          details: isNotEnabled
            ? `O provedor Google OAuth não está ativado no painel do Supabase (${currentRef}). Ative-o em Authentication > Providers > Google.`
            : undefined,
        };
      }

      if (data?.url) {
        // 3. Abre em popup controlado para preservar o contexto do app (especialmente em ambientes com iframe)
        const width = 520;
        const height = 640;
        const left = Math.max(0, (window.screen.width - width) / 2);
        const top = Math.max(0, (window.screen.height - height) / 2);

        const popup = window.open(
          data.url,
          "neuroconecta_google_auth",
          `width=${width},height=${height},top=${top},left=${left},status=no,toolbar=no,menubar=no,resizable=yes`
        );

        if (!popup || popup.closed) {
          setIsLoading(false);
          return {
            error: "O navegador impediu a abertura da janela de autenticação. Clique no botão abaixo para abrir diretamente.",
            popupBlocked: true,
            authUrl: data.url,
          };
        }

        // Timer para resetar estado de loading se o usuário fechar a janela sem autenticar
        const pollTimer = setInterval(() => {
          if (popup.closed) {
            clearInterval(pollTimer);
            setIsLoading(false);
          }
        }, 800);

        return { authUrl: data.url };
      }

      setIsLoading(false);
      return { error: "URL de autenticação com Google não foi gerada pelo Supabase." };
    } catch (err: any) {
      setIsLoading(false);
      const isNotEnabled = String(err?.message || "").toLowerCase().includes("not enabled");
      return {
        error: err?.message || "Falha ao iniciar autenticação com Google.",
        providerDisabled: isNotEnabled,
      };
    }
  };

  const signOut = async (): Promise<boolean> => {
    const choice = await new Promise<LogoutChoice>((resolve) => setAnswerLogout(() => resolve));
    setAnswerLogout(null);
    if (choice === "cancel") return false;

    if (user && !isOfflineMode) {
      await auditService.log({
        actorUserId: user.id,
        action: "LOGOUT",
        entityType: "auth.users",
        entityId: user.id,
        source: "AuthContext.signOut",
      });
      const { error } = await supabase.auth.signOut().catch((e) => ({ error: e }));
      if (error) console.warn("O servidor não confirmou a saída; o token é removido deste aparelho mesmo assim:", error);
    }

    clearAuthTokens(localStorage);
    localStorage.removeItem("neuroconecta_active_user_id");
    if (choice === "erase") purgeDeviceData([localStorage, sessionStorage]);
    else claimDevice(localStorage, GUEST);
    // Recarregar descarta também o que as telas mantinham em memória.
    window.location.replace("/");
    return true;
  };

  const updateProfile = async (partial: Partial<UserProfile>) => {
    if (!user) {
      // Offline guest update
      // Sem conta não há perfil a escolher.
      setUserProfile((prev) => withoutAdmin({ ...prev, ...partial, userRole: "visitante" }));
      return {};
    }

    const before = { ...userProfile };
    // O perfil só vai ao servidor quando a pessoa pede: uma aba antiga não vira pedido sem querer.
    const asksRole = !!partial.userRole && partial.userRole !== userProfile.userRole;
    const updated: UserProfile = {
      ...userProfile,
      ...partial,
      id: user.id,
      email: recordIdentity(user),
      // Perfil novo só vale depois que o servidor responder: ele pode virar um pedido de aprovação.
      userRole: isOfflineMode ? localRole(userProfile.userRole, partial.userRole) : userProfile.userRole,
      professionalRoleType: isOfflineMode ? undefined : userProfile.professionalRoleType,
      requestedRole: userProfile.requestedRole,
      isSuperAdmin: userProfile.isSuperAdmin,
    };

    setUserProfile(updated);
    localStorage.setItem(`neuroconecta_profile_${user.id}`, JSON.stringify(updated));
    localStorage.setItem("neuroconecta_user_profile", JSON.stringify(updated));
    if (isOfflineMode) return {};

    try {
      const remotePayload = {
        id: user.id,
        preferred_name: updated.preferredName,
        pronouns: updated.pronouns,
        ...(asksRole ? { user_role: partial.userRole, professional_role_type: partial.professionalRoleType ?? null } : {}),
        professional_register_number: updated.professionalRegisterNumber,
        diagnosis_status: updated.diagnosisStatus,
        support_level: updated.supportLevel,
        current_focus: updated.currentFocus,
        emergency_contacts: updated.emergencyContacts,
        low_stimulation_mode: updated.lowStimulationMode,
        caregiver_mode: updated.caregiverMode,
        notifications_enabled: updated.notificationsEnabled,
        hidden_modules: updated.hiddenModules,
        updated_at: new Date().toISOString(),
      };

      const { data: saved, error } = await supabase
        .from("profiles")
        .upsert(remotePayload, { onConflict: "id" })
        .select("user_role, requested_role, professional_role_type")
        .single();

      if (error) throw error;
      const confirmedRole = {
        userRole: saved.user_role as UserRole,
        requestedRole: (saved.requested_role || undefined) as UserRole | undefined,
        professionalRoleType: saved.professional_role_type || undefined,
      };
      const confirmed: UserProfile = { ...updated, ...confirmedRole };
      setUserProfile((prev) => ({ ...prev, ...confirmedRole }));
      localStorage.setItem(`neuroconecta_profile_${user.id}`, JSON.stringify(confirmed));
      await auditService.log({
        actorUserId: user.id,
        action: "PROFILE_UPDATED",
        entityType: "profiles",
        entityId: user.id,
        beforeData: before,
        afterData: remotePayload,
        source: "AuthContext.updateProfile",
      });

      return {};
    } catch (err: any) {
      console.warn("Aviso ao sincronizar perfil remoto (mantido íntegro no navegador):", err);
      return { error: "Perfil salvo só neste aparelho: o servidor não confirmou a alteração." };
    }
  };

  const refreshSession = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) await handleSession(session);
    } catch {
      // Offline mode maintained
    }
  };

  const value: AuthContextType = {
    user,
    userProfile,
    canonicalUserId: user?.id || null,
    isLoading,
    isAuthenticated: !!user,
    isSuperAdmin: !isOfflineMode && !!userProfile.isSuperAdmin,
    isOfflineMode,
    signIn,
    signUp,
    signInWithGoogle,
    signInLocal,
    signOut,
    updateProfile,
    refreshSession,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
      {answerLogout && <LogoutDialog isLocalAccount={isOfflineMode} onChoose={answerLogout} />}
    </AuthContext.Provider>
  );
};

export const useCurrentUser = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useCurrentUser deve ser utilizado dentro de um AuthProvider");
  }
  return context;
};

export const useAuth = useCurrentUser;
