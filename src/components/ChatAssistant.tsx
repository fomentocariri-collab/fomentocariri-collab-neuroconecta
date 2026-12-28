import { authHeaders } from "../services/lote1Client";
import React, { useState, useRef, useEffect } from "react";
import {
  Send, Bot, Sparkles, Copy, Check, ChevronDown, Lightbulb, LifeBuoy,
  UserCheck, GraduationCap, Users, MessageSquare, Clock, Info
} from "lucide-react";
import { chatTextToPlain } from "../lib/chatText";
import { ChatText } from "./ChatText";
import { ChatMenu, ChatMenuItem } from "./ChatMenu";
import { UserProfile, ChatMessage, FocusArea, DiagnosisStatus } from "../types";
import { messagesForAi } from "../lib/chatHistory";
import { ASSISTANT_NAME, failureNotice } from "../lib/assistant";

interface ChatAssistantProps {
  userProfile: UserProfile;
  onUpdateProfile: (profile: UserProfile) => void;
  onNavigateToTab: (tab: any) => void;
  onOpenCrisis: () => void;
  initialPrompt?: { prompt: string; role?: InteractionRole } | null;
  onClearInitialPrompt?: () => void;
}

export type InteractionRole = 
  | "meu_apoio" 
  | "educacao" 
  | "familia_cuidado" 
  | "comunicacao_acessibilidade" 
  | "organizacao_rotina";

const CONTEXTS: { id: InteractionRole; label: string; icon: React.ElementType }[] = [
  { id: "meu_apoio", label: "Meu Apoio", icon: UserCheck },
  { id: "educacao", label: "Educação & DUA", icon: GraduationCap },
  { id: "familia_cuidado", label: "Família & Cuidado", icon: Users },
  { id: "comunicacao_acessibilidade", label: "Comunicação & Acessibilidade", icon: MessageSquare },
  { id: "organizacao_rotina", label: "Organização & Rotina", icon: Clock },
];

const SUGGESTIONS: { label: string; prompt: string }[] = [
  { label: "Organizar meu dia", prompt: "Pode me ajudar a organizar o meu dia de forma clara e sem sobrecarga?" },
  { label: "Dividir tarefa em etapas", prompt: "Tenho uma tarefa grande para fazer e estou com dificuldade de começar. Pode me ajudar a dividi-la em etapas simples?" },
  { label: "Pedir instruções por escrito", prompt: "Pode redigir uma mensagem curta e educada pedindo que as instruções da tarefa sejam enviadas por escrito?" },
  { label: "Pedir uso de fones abafadores", prompt: "Pode me ajudar a redigir um pedido para utilizar fones com cancelamento de ruído no ambiente de trabalho ou estudo?" },
  { label: "Adaptar atividade escolar", prompt: "Como posso tornar uma atividade de estudo mais acessível e dividida em passos para reduzir sobrecarga?" },
  { label: "Script para conversa difícil", prompt: "Tenho uma conversa delicada pela frente. Pode me sugerir um roteiro respeitoso para expressar meus limites?" },
  { label: "Autorregulação & Pausa", prompt: "Estou me sentindo sobrecarregado(a). Pode me guiar em uma estratégia simples de respiração ou descompressão sensorial?" },
];

const getSmartAssistantReply = (userMessage: string, profile: UserProfile, role: InteractionRole = "meu_apoio"): string => {
  const text = (userMessage || "").toLowerCase().trim();
  const name = profile.preferredName && profile.preferredName !== "Visitante" ? `, ${profile.preferredName}` : "";

  // 1. Crise e Sobrecarga Aguda
  if (
    text.includes("crise") ||
    text.includes("meltdown") ||
    text.includes("shutdown") ||
    text.includes("panico") ||
    text.includes("pânico") ||
    text.includes("desespero") ||
    text.includes("socorro") ||
    text.includes("sobrecarga") ||
    text.includes("ansiedade")
  ) {
    return `Olá${name}. Estou aqui com você. Se estiver sentindo sobrecarga sensorial ou emocional:

Sua segurança e bem-estar vêm em primeiro lugar.

💙 **Estratégia Imediata de Descompressão:**
1. **Reduza Estímulos:** Vá para um local silencioso, diminua as luzes ou use fones de ouvido.
2. **Exercício de Apoio Sensorial (5-4-3-2-1 Adaptado):**
   - 👁️ Olhe para 5 objetos seguros ao seu redor.
   - 🖐️ Toque em 4 texturas que tragam conforto.
   - 👂 Ouça 3 sons suaves no ambiente (ou teste o Ruído Marrom na aba Som).
   - 👃 Sinta aromas suaves ou respire devagar.
   - 💧 Beba um gole de água fresca devagar.
3. Não tente resolver decisões difíceis agora. Apenas respire no seu próprio ritmo.

⚠️ *Se precisar de acolhimento emergencial humano, use o botão **SOS Crise** no topo ou ligue para o CVV (188) ou SAMU (192).*`;
  }

  // 2. Organizar o Dia e Rotina
  if (
    text.includes("organizar") ||
    text.includes("meu dia") ||
    text.includes("rotina") ||
    text.includes("planejar") ||
    text.includes("agenda")
  ) {
    return `[Apoio à Função Executiva: Estrutura do Dia]
Olá${name}! Ter uma previsão clara do dia reduz a ansiedade e evita a sobrecarga cognitiva.

Aqui está uma proposta de **Estrutura Visual em 4 Blocos Flexíveis**:

🌅 **1. Bloco Manhã (Ativação e Foco Principal):**
• *Ativação Suave (15 min):* Hidratação, luz natural e conferir o que é estritamente essencial.
• *Foco Único do Dia:* Escolha **apenas 1 prioridade central**. Fazer essa única coisa já torna o dia produtivo.
• *Pausa Sensorial (10 min):* Alongamento leve ou silêncio com fones.

☀️ **2. Bloco Tarde (Manutenção e Demandas Práticas):**
• Tarefas mecânicas ou mensagens curtas.
• Intervalo de descompressão antes de mudar de ambiente ou atividade.

🌆 **3. Bloco Fim de Tarde (Fechamento sem Culpa):**
• Registrar o que foi concluído (mesmo as pequenas coisas).
• Deixar pendências anotadas por escrito para esvaziar a mente.

🌙 **4. Bloco Noite (Regulação do Sono):**
• Reduzir luzes brancas 1 hora antes de dormir.
• Som contínuo (ruído marrom ou sons da natureza na aba *Som & Autorregulação*).

💡 **Dica neuroafirmativa:** Se a sua energia estiver baixa hoje, faça a *Regra do 1 Item*: escolha só uma coisa e comemore ao finalizar!`;
  }

  // 3. Dividir Tarefa em Etapas / Paralisia de Início
  if (
    text.includes("dividir") ||
    text.includes("tarefa") ||
    text.includes("etapa") ||
    text.includes("bloqueio") ||
    text.includes("começar") ||
    text.includes("procrastina") ||
    text.includes("paralisia")
  ) {
    return `[Protocolo de Desbloqueio Executivo & Micro-Passos]
Olá${name}! A paralisia de início não é falta de vontade — é sobrecarga do cérebro ao tentar processar o todo de uma vez.

Vamos transformar essa tarefa grande em **micro-ações fáceis de começar**:

1️⃣ **Micro-Ação Zero (Menos de 2 minutos):**
• *Apenas prepare o cenário, sem compromisso de fazer tudo.*
• Exemplo: Se for escrever um texto, abra o documento em branco e digite apenas o título. Se for estudar, abra o livro na página.

2️⃣ **Bloco dos 10 Minutos (Sem Cobrança de Perfeição):**
• Coloque um cronômetro de 10 minutos.
• Faça o que for possível, sabendo que você tem permissão total para parar quando o alarme tocar.

3️⃣ **Pausa de Recompensa (3 a 5 minutos):**
• Levante-se, beba água ou faça um estímulo que te acalme.

4️⃣ **Decisão Consciente:**
• Sente que o fluxo engrenou? Faça mais um bloco de 10 a 15 min.
• Sente que atingiu o limite? Respeite seu ritmo e pause sem culpa.

Qual é a tarefa que você precisa começar hoje? Me diga em poucas palavras e eu divido ela em passos simples para você!`;
  }

  // 4. Pedir Instruções por Escrito
  if (
    text.includes("instruções por escrito") ||
    text.includes("por escrito") ||
    text.includes("pedir instrução") ||
    text.includes("mensagem por escrito")
  ) {
    return `[Modelo de Comunicação: Solicitação por Escrito]
Olá${name}! Pedir orientações por escrito garante clareza, previsibilidade e evita lapsos de memória de trabalho.

Aqui está um modelo pronto, educado e assertivo para você enviar por email ou mensagem:

---
*"Olá [Nome do colega, gestor ou professor], tudo bem?*

*Para que eu possa organizar as etapas com precisão e garantir que nenhum detalhe importante se perca, você poderia me enviar por escrito o resumo dessa demanda com os pontos principais e o prazo de entrega esperado?*

*Isso me ajuda a alinhar expectativas e planejar a execução com qualidade.*

*Muito obrigado(a) pela colaboração!"*
---

💡 **Variação curta para WhatsApp ou chat interno:**
*"Olá! Pode me mandar esses pontos por escrito por aqui rapidinho? Fica bem mais fácil para eu acompanhar e checar cada etapa sem esquecer nada. Obrigado!"*`;
  }

  // 5. Pedir Uso de Fones com Cancelamento de Ruído / Acomodação
  if (
    text.includes("fone") ||
    text.includes("abafador") ||
    text.includes("ruído") ||
    text.includes("acomodação") ||
    text.includes("cancelamento")
  ) {
    return `[Modelo de Comunicação: Acomodação Sensorial & Fones]
Olá${name}! O uso de fones abafadores ou com cancelamento ativo de ruído é uma adaptação de acessibilidade essencial para atenuar ruídos concorrentes e proteger o foco e bem-estar.

Aqui está um modelo assertivo para solicitar essa acomodação no trabalho ou estudo:

---
*"Prezada equipe / [Nome do gestor ou coordenação],*

*Gostaria de formalizar o pedido para utilizar fones com cancelamento de ruído durante as minhas atividades de foco individual.*

*Essa adaptação acústica me permite atenuar os estímulos sonoros concorrentes do ambiente, preservando minha atenção sustentada, conforto sensorial e a qualidade contínua das minhas entregas.*

*Fico à disposição para qualquer alinhamento e agradeço o acolhimento dessa necessidade de acessibilidade.*

*Atenciosamente,*
*[Seu Nome]"*
---

💡 **Dica prática:** Conforme a Lei Brasileira de Inclusão (LBI), adaptações razoáveis de ambiente são direitos que viabilizam a autonomia e produtividade.`;
  }

  // 6. Adaptação Pedagógica & Estudo Escolar
  if (
    text.includes("adaptar atividade") ||
    text.includes("estudo") ||
    text.includes("escola") ||
    text.includes("aula") ||
    text.includes("aluno") ||
    text.includes("pedagógico") ||
    role === "educacao"
  ) {
    return `[Apoio Pedagógico & Desenho Universal para a Aprendizagem (DUA)]
Olá${name}! No contexto educacional, adaptar atividades significa remover barreiras desnecessárias mantendo os objetivos de aprendizado.

Aqui estão 4 estratégias práticas de acessibilidade pedagógica:

1. **Fracionamento de Enunciados Extensos:**
   • Dividir instruções longas em passos numerados e destacados.
   • Usar verbos de comando claros (*Identifique*, *Organize*, *Resolva*).

2. **Apoios Visuais & Previsibilidade:**
   • Quadros visuais e roteiros da aula para antecipar transições de matéria.

3. **Múltiplas Formas de Expressão:**
   • Permitir respostas em tópicos, desenhos explicativos ou áudio quando o foco for a assimilação do conteúdo.

4. **Pausa Sensorial Programada:**
   • Intervalos regulares de 2 minutos para hidratação e autorregulação.`;
  }

  // 7. Script para Conversa Difícil e Limites
  if (
    text.includes("conversa difícil") ||
    text.includes("limite") ||
    text.includes("dizer não") ||
    text.includes("recusar") ||
    text.includes("limites")
  ) {
    return `[Script Social Assertivo: Estabelecendo Limites Saudáveis]
Olá${name}! Dizer "não" de forma educada é um ato de preservação da sua saúde mental e funcionalidade.

Aqui estão roteiros prontos:

1️⃣ **Recusar uma tarefa extra quando você já está no limite:**
*"Agradeço pela confiança. No momento, para manter a qualidade e o prazo das demandas já em andamento, não poderei assumir essa nova tarefa sem sobrecarga. O que podemos priorizar juntos?"*

2️⃣ **Recusar um convite social sem culpa:**
*"Muito obrigado pelo convite! Hoje preciso de um tempo para descansar e recarregar a bateria social, então não poderei comparecer. Espero que se divirtam bastante!"*

3️⃣ **Pedir tempo para pensar:**
*"Recebi sua solicitação. Vou analisar com calma e te respondo até [horário/dia]. Obrigado pela compreensão!"*`;
  }

  // 8. Autorregulação & Pausa Sensorial
  if (
    text.includes("autorregulação") ||
    text.includes("pausa") ||
    text.includes("estresse") ||
    text.includes("ansiedade") ||
    text.includes("respiração")
  ) {
    return `[Guia Rápido de Autorregulação & Pausa Restauradora]
Olá${name}. Reserve estes próximos 3 minutos para cuidar do seu equilíbrio sensorial:

🌬️ **1. Respiração no Ritmo 4-4-6:**
• Inspire suavemente pelo nariz contando até 4.
• Segure o ar com calma contando até 4.
• Solte o ar pela boca bem devagar contando até 6.
*(Repita por 3 ciclos).*

🎧 **2. Conforto Acústico:**
• Na aba **Som & Autorregulação**, teste a *Pausa de 2 minutos* com Ruído Marrom ou Faixa 432 Hz para atenuar ruídos imprevisíveis.

🧘 **3. Alívio de Tensão Muscular:**
• Solte a mandíbula (desencoste os dentes).
• Abaixe os ombros afastando-os das orelhas.
• Solte o peso das mãos sobre o colo.

Você merece esse momento de pausa. Como você está se sentindo agora?`;
  }

  // 9. Autoavaliação do Momento / Discussão
  if (
    text.includes("autoavaliação") ||
    text.includes("autoavaliacao") ||
    text.includes("momento") ||
    text.includes("energia") ||
    text.includes("resultado")
  ) {
    return `[Apoio à Autoavaliação Funcional do Momento]
Olá${name}! Mapear o seu estado atual de energia e sobrecarga sensorial é o primeiro passo para agir com respeito ao seu ritmo.

💡 **Recomendações Práticas:**
• **Se a energia estiver baixa ou houver sobrecarga:** Reduza estímulos imediatamente, proteja-se contra interações sociais exaustivas e adote a *Regra da Única Coisa*.
• **Se a energia estiver estável:** Mantenha blocos curtos de trabalho (15 a 25 min) com pausas obrigatórias para não exaurir sua bateria tardiamente.
• **Se houver paralisia de início:** Escolha uma micro-tarefa de 2 minutos apenas para destravar o movimento.

Como posso te apoiar com o seu próximo passo prático?`;
  }

  // 10. Contextos Específicos
  if (role === "familia_cuidado") {
    return `[Apoio à Família & Rede de Cuidados]
Olá${name}! O papel da rede de apoio é construir um ambiente seguro, com previsibilidade e acolhimento mútuo.

Como posso apoiar a rotina familiar hoje?
• **Previsibilidade doméstica:** Organizar horários estáveis para as refeições, descanso e momentos de silêncio.
• **Antecipação de mudanças:** Planejar como conversar antes sobre alterações de horários, visitas ou consultas.
• **Divisão de tarefas colaborativas:** Estruturar afazeres com a participação da pessoa apoiada respeitando seu ritmo.
• **Comunicação com a escola:** Preparar mensagens informando sobre a semana com clareza e empatia.
• **Ajustes ambientais:** Reduzir excesso de estímulos luminosos, sonoros ou desorganização física nos espaços de descanso.`;
  }

  if (role === "comunicacao_acessibilidade") {
    return `[Comunicação & Acessibilidade]
Olá${name}! Uma comunicação autêntica e clara reduz a ansiedade e garante que suas necessidades sejam compreendidas.

Posso te apoiar a:
• **Criar scripts sociais:** Textos prontos para dizer 'não' educadamente, pedir um tempo para pensar ou recusar um convite sem constrangimento.
• **Solicitar instruções por escrito:** Frases diretas para garantir que detalhes de conversas orais fiquem registrados.
• **Tradução para linguagem literal:** Ajudar a interpretar metáforas ou expressões implícitas que pareçam confusas.
• **Apoio a CAA (Comunicação Aumentativa e Alternativa):** Elaborar frases curtas com vocabulário direto para painéis ou cartões.

Qual situação comunicativa você gostaria de praticar ou preparar?`;
  }

  if (role === "organizacao_rotina") {
    return `[Organização & Rotina Funcional]
Olá${name}! Estruturar a rotina com clareza visual alivia a fadiga mental e facilita o início das tarefas.

Posso te apoiar com:
• **Estruturação do dia:** Dividir o dia em blocos realistas (Manhã, Tarde e Noite) com margem para pausas.
• **Dividir uma tarefa grande em etapas:** Transformar uma demanda complexa em passos de 10 a 15 minutos.
• **Rotina para dias de baixa energia:** Identificar o que é estritamente essencial e o que pode esperar quando a energia está baixa.
• **Checklist de saída de casa:** Listar itens essenciais para não esquecer nada ao sair (chaves, documentos, fones, água).

Qual atividade você gostaria de organizar agora?`;
  }

  return `Olá${name}! Sou a ${ASSISTANT_NAME}, assistente de IA do **NeuroConecta**.

Recebi sua mensagem sobre "${userMessage.substring(0, 80)}".

Como posso te apoiar agora?
1. 🗓️ **Organizar o seu dia:** Dividir tarefas grandes em passos simples e fáceis de começar.
2. ✍️ **Preparar mensagens:** Redigir pedidos de apoio, acomodação ou instruções por escrito.
3. 🧘 **Autorregulação:** Encontrar momentos de pausa e estratégias de descompressão sensorial.
4. 🧭 **Recursos do NeuroConecta:** Indicar sons relaxantes, scripts sociais prontos ou rotinas visuais.

Escreva o que você precisa ou abra **Sugestões**, na lâmpada ao lado do campo de mensagem.`;
};

export const ChatAssistant: React.FC<ChatAssistantProps> = ({
  userProfile,
  onUpdateProfile,
  onNavigateToTab,
  onOpenCrisis,
  initialPrompt,
  onClearInitialPrompt,
}) => {
  const isDark = userProfile.lowStimulationMode;

  const [interactionRole, setInteractionRole] = useState<InteractionRole>("meu_apoio");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Onboarding local state if user hasn't filled profile
  const [onboardingStep, setOnboardingStep] = useState<1 | 2 | 3 | "done">(
    userProfile.onboardingCompleted ? "done" : 1
  );
  const [tempName, setTempName] = useState(userProfile.preferredName || "");

  useEffect(() => {
    if (userProfile.onboardingCompleted) {
      setOnboardingStep("done");
    }
    if (userProfile.preferredName && userProfile.preferredName !== "Visitante") {
      setTempName(userProfile.preferredName);
    }
  }, [userProfile.onboardingCompleted, userProfile.preferredName]);

  const chatRef = useRef<HTMLDivElement>(null);
  const lastMessageRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Rola só a conversa, nunca a página. Resposta longa aparece pelo começo, para ler de cima.
  useEffect(() => {
    const chat = chatRef.current;
    if (!chat) return;
    const last = lastMessageRef.current;
    const bottom = chat.scrollHeight - chat.clientHeight;
    const top = !isLoading && last
      ? last.getBoundingClientRect().top - chat.getBoundingClientRect().top + chat.scrollTop - 12
      : bottom;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    chat.scrollTo({ top: Math.min(top, bottom), behavior: calm ? "auto" : "smooth" });
  }, [messages, isLoading]);

  // O campo cresce com o texto, até o limite de max-h.
  useEffect(() => {
    const field = inputRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }, [inputText]);

  // Initial welcome message if conversation is empty
  useEffect(() => {
    if ((messages.length === 0 || (messages.length === 1 && messages[0].id === "msg-welcome")) && onboardingStep === "done") {
      const realName = userProfile.preferredName && userProfile.preferredName !== "Visitante" ? `, ${userProfile.preferredName}` : "";
      const initialGreeting: ChatMessage = {
        id: "msg-welcome",
        role: "assistant",
        content: `Olá${realName}! Sou a ${ASSISTANT_NAME}, assistente de IA do **NeuroConecta**.

Como posso apoiar você hoje?

Escreva do seu jeito ou abra **Sugestões**, na lâmpada ao lado do campo de mensagem.`,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
      setMessages([initialGreeting]);
    }
  }, [onboardingStep, userProfile.preferredName]);

  // Auto-trigger message if navigated with initialPrompt
  useEffect(() => {
    if (initialPrompt && initialPrompt.prompt) {
      if (initialPrompt.role) {
        setInteractionRole(initialPrompt.role);
      }
      handleSendMessage(initialPrompt.prompt);
      onClearInitialPrompt?.();
    }
  }, [initialPrompt]);

  const handleSendMessage = async (textToSend?: string) => {
    const text = textToSend || inputText;
    if (!text.trim() || isLoading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: text,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInputText("");
    setIsLoading(true);

    let replyText = "";
    let notice: string | undefined = failureNotice();

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: await authHeaders(),
        body: JSON.stringify({
          messages: messagesForAi(newMessages),
          interactionRole,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data && data.reply) {
          replyText = data.reply;
          notice = data.source === "ai" ? undefined : failureNotice(data.reason);
        }
      } else if (response.status === 401) {
        notice = "Entre na sua conta para falar com a IA.";
      } else if (response.status === 429) {
        notice = "Foram muitas mensagens em pouco tempo. Aguarde um minuto.";
      }
    } catch (err) {
      console.warn("API de chat indisponível, utilizando resposta local inteligente:", err);
    }

    // Always fallback to smart response if API returned empty or failed
    if (!replyText) {
      replyText = getSmartAssistantReply(text, userProfile, interactionRole);
    }

    const assistantMsg: ChatMessage = {
      id: `assistant-${Date.now()}`,
      role: "assistant",
      content: replyText,
      notice,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    setMessages((prev) => [...prev, assistantMsg]);
    setIsLoading(false);
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Onboarding submit
  const finishOnboarding = (focus: FocusArea, diagStatus?: DiagnosisStatus) => {
    const updated = {
      ...userProfile,
      preferredName: tempName.trim() || "Amigo(a)",
      diagnosisStatus: diagStatus || userProfile.diagnosisStatus,
      currentFocus: focus,
      onboardingCompleted: true,
    };
    onUpdateProfile(updated);
    setOnboardingStep("done");
  };

  const context = CONTEXTS.find((c) => c.id === interactionRole)!;

  return (
    <div className={`flex flex-col flex-1 min-h-0 w-full ${isDark ? "bg-slate-950" : "bg-slate-100"}`}>

      {/* Cabeçalho da conversa */}
      <div className={`shrink-0 border-b ${isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200"}`}>
        <div className="max-w-4xl mx-auto px-3 sm:px-4 py-2 flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-teal-700 text-white flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className={`text-base font-bold leading-tight ${isDark ? "text-slate-100" : "text-slate-900"}`}>{ASSISTANT_NAME}</h2>
            <p role="status" className={`text-xs ${isDark ? "text-slate-400" : "text-slate-600"}`}>
              {isLoading ? "digitando..." : "Assistente de IA"}
            </p>
          </div>
          <ChatMenu
            title="Sobre o que vamos conversar?"
            isDark={isDark}
            align="right"
            side="bottom"
            buttonLabel={`Assunto da conversa: ${context.label}`}
            buttonClassName={`min-h-11 px-3 rounded-full text-sm font-medium flex items-center gap-1.5 transition ${
              isDark ? "text-slate-200 hover:bg-slate-800" : "text-slate-700 hover:bg-slate-100"
            }`}
            button={<><span className="max-w-36 sm:max-w-none truncate">{context.label}</span><ChevronDown className="w-4 h-4 shrink-0" /></>}
          >
            {(close) => CONTEXTS.map(({ id, label, icon: Icon }) => (
              <ChatMenuItem
                key={id}
                isDark={isDark}
                checked={id === interactionRole}
                onSelect={() => { setInteractionRole(id); close(); }}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="flex-1">{label}</span>
                {id === interactionRole && <Check className="w-4 h-4 shrink-0 text-teal-500" />}
              </ChatMenuItem>
            ))}
          </ChatMenu>
        </div>
      </div>

      {/* Conversa */}
      <div ref={chatRef} className="relative flex-1 min-h-0 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-3 sm:px-4 py-4 space-y-3">
          {/* Onboarding Box if not completed */}
          {onboardingStep !== "done" && (
            <div className={`rounded-2xl p-5 shadow-xl space-y-4 border ${
              isDark 
                ? "bg-slate-900 border-teal-700/80 text-slate-100" 
                : "bg-white border-teal-200 text-slate-900 shadow-md"
            }`}>
              <div className="flex items-center gap-3 text-teal-600 dark:text-teal-300">
                <Sparkles className="w-6 h-6 text-teal-500 animate-pulse" />
                <h2 className="text-lg font-bold">Bem-vindo(a) ao NeuroConecta!</h2>
              </div>
              <p className={`${isDark ? "text-slate-300" : "text-slate-600"} text-sm leading-relaxed`}>
                Para personalizar melhor seu atendimento com linguagem neuroafirmativa, nos diga brevemente:
              </p>

              {onboardingStep === 1 && (
                <div className="space-y-3">
                  <label className={`block text-sm font-semibold ${isDark ? "text-slate-200" : "text-slate-700"}`}>
                    1. Como prefere ser chamado(a)?
                  </label>
                  <input
                    type="text"
                    value={tempName}
                    onChange={(e) => setTempName(e.target.value)}
                    placeholder="Seu nome ou apelido"
                    className={`w-full px-4 py-2.5 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                      isDark
                        ? "bg-slate-950 border border-slate-700 text-slate-100"
                        : "bg-slate-50 border border-slate-300 text-slate-900"
                    }`}
                  />
                  <button
                    onClick={() => setOnboardingStep(2)}
                    className="px-5 py-2.5 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-sm font-semibold transition"
                  >
                    Avançar
                  </button>
                </div>
              )}

              {onboardingStep === 2 && (
                <div className="space-y-3">
                  <label className={`block text-sm font-semibold ${isDark ? "text-slate-200" : "text-slate-700"}`}>
                    2. {tempName ? `${tempName}, você` : "Você"} já possui diagnóstico de TEA ou está em processo de investigação?
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-sm">
                    {[
                      { label: "Autodiagnosticado / Identificação", val: "autodiagnosticado" },
                      { label: "Em processo de investigação", val: "investigacao" },
                      { label: "Possuo laudo formal confirmado", val: "laudo_formal" },
                      { label: "Familiar / Cuidador", val: "familiar_apoiador" },
                      { label: "Prefiro não informar", val: "nao_informado" },
                    ].map((opt) => (
                      <button
                        key={opt.val}
                        onClick={() => {
                          onUpdateProfile({ ...userProfile, diagnosisStatus: opt.val as DiagnosisStatus });
                          setOnboardingStep(3);
                        }}
                        className={`p-3 border rounded-xl text-left font-medium transition ${
                          isDark
                            ? "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200"
                            : "bg-slate-50 hover:bg-teal-50 border-slate-200 text-slate-800"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {onboardingStep === 3 && (
                <div className="space-y-3">
                  <label className={`block text-sm font-semibold ${isDark ? "text-slate-200" : "text-slate-700"}`}>
                    3. Qual área da vida você gostaria de trabalhar hoje?
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs sm:text-sm">
                    {[
                      { label: "📅 Rotina & Pausas", focus: "rotina" },
                      { label: "📋 Testes & Autoavaliação", focus: "testes" },
                      { label: "🌊 Regulação Sensorial", focus: "sensorial" },
                      { label: "💬 Comunicação & Scripts", focus: "comunicacao" },
                      { label: "🆘 Prevenção de Crises", focus: "crise" },
                      { label: "📚 Aprendizado & Conceitos", focus: "aprendizado" },
                    ].map((item) => (
                      <button
                        key={item.focus}
                        onClick={() => finishOnboarding(item.focus as FocusArea)}
                        className={`p-3 border rounded-xl text-center font-medium transition ${
                          isDark
                            ? "bg-teal-950/80 hover:bg-teal-900 border-teal-800 text-teal-200"
                            : "bg-teal-50 hover:bg-teal-100 border-teal-200 text-teal-800"
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {messages.map((msg, idx) => {
            const mine = msg.role === "user";
            return (
              <div
                key={msg.id}
                ref={idx === messages.length - 1 ? lastMessageRef : undefined}
                className={`flex ${mine ? "justify-end" : "justify-start"}`}
              >
                <div className={`max-w-[88%] sm:max-w-[78%] min-w-0 rounded-2xl px-3.5 pt-2.5 pb-1.5 shadow-sm text-base leading-relaxed ${
                  mine
                    ? `rounded-tr-sm ${isDark ? "bg-teal-800 text-white" : "bg-teal-100 text-slate-900"}`
                    : `rounded-tl-sm ${isDark ? "bg-slate-800 text-slate-100" : "bg-white text-slate-900"}`
                }`}>
                  <span className="sr-only">{mine ? "Você:" : `${ASSISTANT_NAME}:`}</span>
                  {msg.notice && (
                    <div role="status" className={`flex items-start gap-2 text-sm rounded-xl px-3 py-2 mb-2 ${
                      isDark ? "bg-amber-950/60 text-amber-200" : "bg-amber-50 text-amber-900"
                    }`}>
                      <Info className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{msg.notice} O texto abaixo é uma resposta pronta do app, não da IA.</span>
                    </div>
                  )}
                  {mine
                    ? <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                    : <ChatText content={msg.content} />}
                  <div className={`flex items-center justify-end gap-1 text-xs ${
                    mine ? (isDark ? "text-teal-100" : "text-teal-900") : isDark ? "text-slate-400" : "text-slate-600"
                  }`}>
                    {!mine && msg.id !== "msg-welcome" && (
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, chatTextToPlain(msg.content))}
                        className={`-ml-2 mr-auto px-2 py-1.5 rounded-lg flex items-center gap-1.5 transition ${
                          isDark ? "hover:bg-slate-700 hover:text-slate-100" : "hover:bg-slate-100 hover:text-slate-900"
                        }`}
                      >
                        {copiedId === msg.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === msg.id ? "Copiado" : "Copiar"}</span>
                      </button>
                    )}
                    <span>{msg.timestamp}</span>
                  </div>
                </div>
              </div>
            );
          })}

          {isLoading && (
            <div className="flex justify-start" aria-hidden="true">
              <div className={`rounded-2xl rounded-tl-sm px-4 py-4 shadow-sm flex gap-1.5 ${isDark ? "bg-slate-800" : "bg-white"}`}>
                {[0, 200, 400].map((delay) => (
                  <span
                    key={delay}
                    className="w-2 h-2 rounded-full bg-teal-500 motion-safe:animate-pulse"
                    style={{ animationDelay: `${delay}ms` }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Campo de mensagem */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSendMessage();
        }}
        className={`shrink-0 border-t ${isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200"}`}
      >
        <div className="max-w-4xl mx-auto px-2 sm:px-4 py-2 flex items-end gap-2">
          <ChatMenu
            title="Sugestões"
            isDark={isDark}
            align="left"
            side="top"
            buttonLabel="Sugestões"
            buttonClassName={`h-11 min-w-11 px-3 rounded-full text-sm font-medium flex items-center justify-center gap-1.5 transition ${
              isDark ? "text-slate-300 hover:bg-slate-800" : "text-slate-700 hover:bg-slate-100"
            }`}
            button={<><Lightbulb className="w-5 h-5 shrink-0" /><span className="hidden sm:inline">Sugestões</span></>}
          >
            {(close) => (
              <>
                {SUGGESTIONS.map(({ label, prompt }) => (
                  <ChatMenuItem
                    key={label}
                    isDark={isDark}
                    disabled={isLoading}
                    onSelect={() => { close(); handleSendMessage(prompt); }}
                  >
                    {label}
                  </ChatMenuItem>
                ))}
                <div className={`my-1 border-t ${isDark ? "border-slate-700" : "border-slate-200"}`} />
                <ChatMenuItem isDark={isDark} onSelect={() => { close(); onOpenCrisis(); }}>
                  <LifeBuoy className="w-4 h-4 shrink-0 text-rose-500" />
                  <span className="font-semibold">Apoio em crise</span>
                </ChatMenuItem>
              </>
            )}
          </ChatMenu>
          <textarea
            ref={inputRef}
            rows={1}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                handleSendMessage();
              }
            }}
            aria-label={`Mensagem para a ${ASSISTANT_NAME}`}
            placeholder="Mensagem"
            className={`flex-1 min-w-0 min-h-11 max-h-36 px-4 py-2.5 border rounded-3xl text-base leading-normal resize-none focus:outline-none focus:ring-2 focus:ring-teal-500 ${
              isDark
                ? "bg-slate-950 border-slate-700 text-slate-100 placeholder-slate-400"
                : "bg-white border-slate-300 text-slate-900 placeholder-slate-500"
            }`}
          />
          <button
            type="submit"
            disabled={!inputText.trim() || isLoading}
            aria-label="Enviar"
            title="Enviar"
            className="w-11 h-11 bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white rounded-full transition flex items-center justify-center shrink-0"
          >
            <Send className="w-5 h-5" />
          </button>
        </div>
        <p className={`pt-1.5 text-xs text-center ${isDark ? "text-slate-300" : "text-slate-600"}`}>
          A conversa vai para um serviço de IA do Google. Não escreva nomes, documentos nem dados de saúde de ninguém.
        </p>
      </form>
    </div>
  );
};
