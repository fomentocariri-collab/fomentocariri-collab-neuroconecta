import React, { useState, useEffect } from "react";
import { Navbar, NavTab } from "./components/Navbar";
import { Sidebar } from "./components/Sidebar";
import { ChatAssistant } from "./components/ChatAssistant";
import { MusicotherapyHub } from "./components/MusicotherapyHub";
import { StimmingGamesHub } from "./components/StimmingGamesHub";
import { TestCenter } from "./components/TestCenter";
import { RoutinePlanner } from "./components/RoutinePlanner";
import { AgendaAndMeds } from "./components/AgendaAndMeds";
import { SensoryHub } from "./components/SensoryHub";
import { MoodTracker } from "./components/MoodTracker";
import { MomentAssessment } from "./components/MomentAssessment";
import { CommunicationHub } from "./components/CommunicationHub";
import { AccessibleActivityPlanner } from "./components/AccessibleActivityPlanner";
import { FunctionalLearningProfile } from "./components/FunctionalLearningProfile";
import { ReportHub } from "./components/ReportHub";
import { SupabaseHub } from "./components/SupabaseHub";
import { ScriptsHub } from "./components/ScriptsHub";
import { CaregiverHub } from "./components/CaregiverHub";
import { EducationHub } from "./components/EducationHub";
import { CrisisModal } from "./components/CrisisModal";
import { UserProfileModal } from "./components/UserProfileModal";
import { AuthModal } from "./components/AuthModal";
import { FooterAndContact } from "./components/FooterAndContact";
import { AccessHub } from "./components/AccessHub";
import { RoleNotice } from "./components/RoleNotice";
import { LandingCoverScreen } from "./components/LandingCoverScreen";
import { ShareManagerModal } from "./components/ShareManagerModal";
import { FunctionalPlanModal } from "./components/FunctionalPlanModal";
import { DependentsModal } from "./components/DependentsModal";
import { Lock } from "lucide-react";
import { UserProfile } from "./types";
import { useAccess } from "./contexts/AccessContext";
import { useAccount } from "./contexts/AccountContext";
import { useCurrentUser } from "./contexts/AuthContext";

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>("chat");

  const { 
    userProfile, 
    canonicalUserId,
    isAuthenticated, 
    updateProfile, 
    signOut,
  } = useCurrentUser();

  const { isDependent } = useAccount();
  const { role, can, home } = useAccess();
  // A conversa ocupa a tela toda, sem rodapé nem rolagem da página.
  const isChatOpen = activeTab === "chat" && can("chat");
  const goHome = () => setActiveTab(home as NavTab);

  // Sidebar responsive & collapse state
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("neuroconecta_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isExploringAsGuest, setIsExploringAsGuest] = useState(false);

  // Ao entrar, sair ou mudar de perfil, começa na tela inicial daquele perfil.
  useEffect(() => {
    setActiveTab(home as NavTab);
  }, [role]);

  // Modals state
  const [isCrisisOpen, setIsCrisisOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isShareManagerOpen, setIsShareManagerOpen] = useState(false);
  const [isFunctionalPlanOpen, setIsFunctionalPlanOpen] = useState(false);
  const [isDependentsOpen, setIsDependentsOpen] = useState(false);
  const [chatInitialPrompt, setChatInitialPrompt] = useState<{ prompt: string; role?: any } | null>(null);

  const handleNavigateToChat = (prompt?: string, role?: any) => {
    if (prompt) {
      setChatInitialPrompt({ prompt, role });
    }
    setActiveTab("chat");
  };

  // Profile save handler (updates AuthContext, local storage, and Supabase public.profiles)
  const handleSaveProfile = async (updated: UserProfile) => {
    await updateProfile(updated);
  };

  const handleLoginSuccess = () => {
    setIsAuthOpen(false);
    setIsExploringAsGuest(false);
  };

  const handleLogout = async () => {
    if (!(await signOut())) return;
    setIsExploringAsGuest(false);
  };

  const toggleLowStimMode = () => {
    handleSaveProfile({
      ...userProfile,
      lowStimulationMode: !userProfile.lowStimulationMode,
    });
  };

  // If user is not authenticated, show the clean Cover Screen with secure login/register
  if (!isAuthenticated && !isExploringAsGuest) {
    return (
      <>
        <LandingCoverScreen
          onOpenAuth={() => setIsAuthOpen(true)}
          onExploreAsGuest={() => setIsExploringAsGuest(true)}
          isDark={userProfile.lowStimulationMode}
        />
        <AuthModal
          isOpen={isAuthOpen}
          onClose={() => setIsAuthOpen(false)}
          currentUser={userProfile}
          onLoginSuccess={handleLoginSuccess}
          onLogout={handleLogout}
          isDark={userProfile.lowStimulationMode}
        />
      </>
    );
  }

  return (
    <div
      className={`min-h-screen font-sans transition-colors duration-300 flex flex-col ${
        userProfile.lowStimulationMode
          ? "theme-dark bg-slate-950 text-slate-100"
          : "theme-light bg-slate-50 text-slate-900"
      }`}
    >
      {/* Top Header Bar */}
      <div className="no-print">
        <Navbar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          userProfile={userProfile}
          onOpenCrisis={() => setIsCrisisOpen(true)}
          onOpenProfile={() => setIsProfileOpen(true)}
          onOpenAuth={() => setIsAuthOpen(true)}
          toggleLowStimMode={toggleLowStimMode}
          onOpenShareManager={() => setIsShareManagerOpen(true)}
          onOpenFunctionalPlan={() => setIsFunctionalPlanOpen(true)}
          onOpenDependents={() => setIsDependentsOpen(true)}
          isSidebarCollapsed={isSidebarCollapsed}
          onToggleSidebar={() => {
            const next = !isSidebarCollapsed;
            setIsSidebarCollapsed(next);
            try {
              localStorage.setItem("neuroconecta_sidebar_collapsed", String(next));
            } catch (e) {
              console.error(e);
            }
          }}
          onToggleMobileMenu={() => setIsMobileSidebarOpen(true)}
        />
      </div>

      {/* Main Application Shell with Retractable Sidebar */}
      <div className="flex flex-1 relative">
        {/* Retractable Thematic Sidebar */}
        <div className="no-print">
          <Sidebar
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            isCollapsed={isSidebarCollapsed}
            setIsCollapsed={setIsSidebarCollapsed}
            isMobileOpen={isMobileSidebarOpen}
            setIsMobileOpen={setIsMobileSidebarOpen}
            isDark={userProfile.lowStimulationMode}
          />
        </div>

        {/* Dynamic Main Content Container adjusting smoothly to sidebar width */}
        <main 
          className={`flex-1 flex flex-col transition-all duration-300 ease-in-out min-w-0 ${
            isSidebarCollapsed ? "lg:ml-20" : "lg:ml-64"
          } ${isChatOpen ? "h-[calc(100dvh-4rem)]" : ""}`}
        >
          {/* Guest Mode Indicator Notification (if user is exploring without Supabase account) */}
          {!isAuthenticated && isExploringAsGuest && (
            <div className="no-print mx-4 mt-3 p-3 bg-amber-950/80 border border-amber-700/80 rounded-2xl flex items-center justify-between text-amber-200 text-xs shadow-sm">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                <span>
                  <strong>Modo de Exploração Ativo:</strong> Seus dados estão salvos localmente neste navegador. Para garantir persistência canônica e isolamento LGPD entre dispositivos, conecte sua conta.
                </span>
              </div>
              <button
                onClick={() => setIsAuthOpen(true)}
                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-xl text-xs transition shadow shrink-0 ml-3"
              >
                Conectar Conta
              </button>
            </div>
          )}

          <RoleNotice />

          {/* Module View Content */}
          {/* A chave remonta o módulo quando a conta muda: ele não carrega o que era de quem usava antes. */}
          <div key={canonicalUserId ?? "guest"} className={isChatOpen ? "flex-1 min-h-80 flex flex-col" : "flex-1 p-3 sm:p-6"}>
            {!can(activeTab) ? (
              <div className="max-w-md mx-auto my-16 p-8 bg-slate-900 border border-slate-800 rounded-3xl text-center space-y-4 text-slate-300 shadow-xl">
                <Lock className="w-8 h-8 mx-auto text-slate-400" />
                <h3 className="text-xl font-bold text-white">Módulo fora do seu perfil</h3>
                <p className="text-xs leading-relaxed">
                  {isAuthenticated
                    ? "Se você precisa dele, peça a um administrador ou confira o perfil escolhido em Meu Perfil."
                    : "Entre ou crie uma conta para usar este módulo e guardar seus registros."}
                </p>
                <button
                  onClick={isAuthenticated ? goHome : () => setIsAuthOpen(true)}
                  className="px-5 py-2.5 bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold rounded-xl transition shadow"
                >
                  {isAuthenticated ? "Voltar ao início" : "Entrar ou criar conta"}
                </button>
              </div>
            ) : (
              <>
                {/* Meu Dia a Dia */}
                {activeTab === "rotina" && <RoutinePlanner />}
                {activeTab === "humor" && (
                  <MoodTracker
                    isDark={userProfile.lowStimulationMode}
                    userProfile={userProfile}
                    onOpenShareModal={isDependent ? undefined : () => setIsShareManagerOpen(true)}
                  />
                )}
                {activeTab === "momento" && (
                  <MomentAssessment
                    onNavigateToChat={can("chat") ? handleNavigateToChat : undefined}
                    onNavigateToSounds={() => setActiveTab("musicoterapia")}
                    onNavigateToTab={(tab) => setActiveTab(tab as NavTab)}
                    isDark={userProfile.lowStimulationMode}
                  />
                )}
                {activeTab === "musicoterapia" && (
                  <MusicotherapyHub isDark={userProfile.lowStimulationMode} />
                )}
                {activeTab === "sensorial" && (
                  <SensoryHub
                    isDark={userProfile.lowStimulationMode}
                    userProfile={userProfile}
                  />
                )}
                {activeTab === "jogos" && (
                  <StimmingGamesHub isDark={userProfile.lowStimulationMode} />
                )}
                {activeTab === "agenda" && (
                  <AgendaAndMeds isDark={userProfile.lowStimulationMode} />
                )}

                {/* Comunicação & Apoio */}
                {activeTab === "chat" && (
                  <ChatAssistant
                    userProfile={userProfile}
                    onUpdateProfile={handleSaveProfile}
                    onNavigateToTab={(tab) => setActiveTab(tab as NavTab)}
                    onOpenCrisis={() => setIsCrisisOpen(true)}
                    initialPrompt={chatInitialPrompt}
                    onClearInitialPrompt={() => setChatInitialPrompt(null)}
                  />
                )}
                {activeTab === "comunicacao" && <CommunicationHub />}
                {activeTab === "atividade" && (
                  <AccessibleActivityPlanner isDark={userProfile.lowStimulationMode} />
                )}
                {activeTab === "educacao" && <EducationHub />}
                {activeTab === "cuidador" && (
                  <CaregiverHub
                    currentSupportLevel={userProfile.supportLevel}
                    userName={userProfile.preferredName || "Visitante"}
                    userProfile={userProfile}
                    onOpenFunctionalPlan={() => setIsFunctionalPlanOpen(true)}
                  />
                )}

                {/* Avaliações & Métricas */}
                {activeTab === "testes" && (
                  <TestCenter
                    onNavigateToChat={can("chat") ? handleNavigateToChat : undefined}
                    onNavigateToSounds={() => setActiveTab("musicoterapia")}
                    onNavigateToTab={(tab) => setActiveTab(tab as NavTab)}
                    userProfile={userProfile}
                  />
                )}
                {activeTab === "aprendizagem" && (
                  <FunctionalLearningProfile isDark={userProfile.lowStimulationMode} />
                )}
                {activeTab === "relatorio" && (
                  <ReportHub
                    userProfile={userProfile}
                    onNavigateToTab={(tab) => setActiveTab(tab as NavTab)}
                    isDark={userProfile.lowStimulationMode}
                  />
                )}

                {/* Administração & Dados */}
                {activeTab === "acessos" && <AccessHub />}
                {activeTab === "supabase" && <SupabaseHub />}
                {activeTab === "scripts" && <ScriptsHub />}
              </>
            )}
          </div>

          {/* Footer & Fale Conosco */}
          {!isChatOpen && (
            <div className="no-print mt-auto">
              <FooterAndContact isDark={userProfile.lowStimulationMode} />
            </div>
          )}
        </main>
      </div>

      {/* Emergency Crisis / Meltdown Support Modal */}
      <CrisisModal
        isOpen={isCrisisOpen}
        onClose={() => setIsCrisisOpen(false)}
        userProfile={userProfile}
        toggleLowStimMode={toggleLowStimMode}
      />

      {/* User Profile Modal */}
      {isProfileOpen && (
        <UserProfileModal
          isOpen
          onClose={() => setIsProfileOpen(false)}
          userProfile={userProfile}
          onSaveProfile={handleSaveProfile}
        />
      )}

      {/* Interactive Account & LGPD Auth Modal */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        currentUser={userProfile}
        onLoginSuccess={handleLoginSuccess}
        onLogout={handleLogout}
        isDark={userProfile.lowStimulationMode}
      />

      {/* Share Grants & Privacy Manager Modal */}
      <ShareManagerModal
        isOpen={isShareManagerOpen}
        onClose={() => setIsShareManagerOpen(false)}
        userProfile={userProfile}
      />

      {isDependentsOpen && <DependentsModal onClose={() => setIsDependentsOpen(false)} />}

      {/* Functional Support Plan Modal */}
      <FunctionalPlanModal
        isOpen={isFunctionalPlanOpen}
        onClose={() => setIsFunctionalPlanOpen(false)}
        userProfile={userProfile}
      />
    </div>
  );
}
