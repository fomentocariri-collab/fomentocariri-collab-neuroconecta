import { 
  MusicTherapyGoalKey, 
  MusicTherapyInterventionKey, 
  MusicTherapyResponseKey, 
  MusicTherapySession 
} from "../types";

export interface GoalDefinition {
  key: MusicTherapyGoalKey;
  label: string;
  category: string;
  defaultFocus: string;
  clinicalRationale: string;
}

export const MUSIC_THERAPY_GOAL_DEFINITIONS: GoalDefinition[] = [
  {
    key: "comunicacao",
    label: "Comunicação",
    category: "Linguagem & Expressão",
    defaultFocus: "Prosódia, vocalização, turnos comunicativos e intenção expressiva",
    clinicalRationale: "A melodia e a métrica ativam redes bilaterais da linguagem, facilitando a emergência de vocalizações e turnos comunicativos recíprocos."
  },
  {
    key: "interacao_social",
    label: "Interação Social",
    category: "Relacional & Vínculo",
    defaultFocus: "Contato visual mediado pelo som, sincronia interpessoal e cooperação",
    clinicalRationale: "O instrumento musical funciona como terceiro objeto mediador, despressurizando o contato direto e criando espaço seguro para sincronia e empatia."
  },
  {
    key: "atencao",
    label: "Atenção",
    category: "Funções Executivas",
    defaultFocus: "Atenção sustentada ao pulso musical, foco compartilhado e alternância",
    clinicalRationale: "A previsibilidade rítmica ancora os ciclos oscilatórios corticais, treinando controle inibitório e permanência atenta na proposta."
  },
  {
    key: "regulacao_emocional",
    label: "Regulação Emocional",
    category: "Afeto & Sistema Autônomo",
    defaultFocus: "Modulação autonômica do estresse, descompressão e identificação afetiva",
    clinicalRationale: "Andamentos moderados e harmonias modais estáveis ativam o sistema nervoso parassimpático, reduzindo estados de hiperarousal e ansiedade."
  },
  {
    key: "coordenacao_motora",
    label: "Coordenação Motora",
    category: "Neurofuncional & Práxis",
    defaultFocus: "Estimulação auditivo-motora (RAS), dissociação de cinturas e motricidade fina",
    clinicalRationale: "O acoplamento auditivo-motor (córtex auditivo-cerebelo-área motora) otimiza o planejamento motor e a fluidez dos movimentos corporais."
  },
  {
    key: "imitacao",
    label: "Imitação",
    category: "Neurodesenvolvimento",
    defaultFocus: "Espelhamento de padrões rítmicos, gestos sonoros e modulações vocais",
    clinicalRationale: "Estimula o sistema de neurônios-espelho por meio da reprodução de gestos percussivos simples e inflexões sonoras lúdicas."
  },
  {
    key: "integracao_sensorial",
    label: "Integração Sensorial",
    category: "Processamento Sensorial",
    defaultFocus: "Acomodação proprioceptiva (tocar), vibração tátil e tolerância acústica",
    clinicalRationale: "A vibração acústica corporal e a exploração de timbres diversos organizam respostas sensoriais em pessoas com hipo ou hiper-reatividade."
  }
];

export interface InterventionDefinition {
  key: MusicTherapyInterventionKey;
  label: string;
  description: string;
  suggestedTechniques: string[];
  recommendedInstruments: string[];
}

export const MUSIC_THERAPY_INTERVENTIONS: InterventionDefinition[] = [
  {
    key: "canto",
    label: "Canto",
    description: "Uso vocal expressivo para ancoragem afetiva, prosódia e estruturação da fala.",
    suggestedTechniques: [
      "Canção de Acolhimento Previsível",
      "Vocalizações Lúdicas com Vogais Sustentadas",
      "Canção Temática Estruturada com Pausas",
      "Canção de Despedida e Fechamento"
    ],
    recommendedInstruments: ["Voz do Terapeuta", "Microfone Suave", "Ukulele Acompanhador"]
  },
  {
    key: "instrumento",
    label: "Instrumento",
    description: "Exploração instrumental direta para causa-efeito, preensão e expressão não-verbal.",
    suggestedTechniques: [
      "Exploração Sensorial Tátil dos Timbres",
      "Alternância de Turnos Instrumentais",
      "Tocar Forte/Fraco (Dinâmica Sonoro-Motora)",
      "Escolha Autônoma de Instrumento"
    ],
    recommendedInstruments: ["Ocean Drum", "Tambor Xamânico / Djembê", "Xilofone Pentatônico", "Sinos Tubulares", "Teclado com Timbres Quentes"]
  },
  {
    key: "ritmo",
    label: "Ritmo",
    description: "Estruturação temporal neuromotora para ancoragem atencional e regulação motora.",
    suggestedTechniques: [
      "Pulso Isocrônico Estável (60-80 BPM)",
      "Estimulação Auditivo-Motora (RAS)",
      "Jogos Rítmicos de 'Toca e Para' (Controle Inibitório)",
      "Sincronização Bilateral de Mãos"
    ],
    recommendedInstruments: ["Metrônomo Acústico / Visual", "Claves de Madeira", "Chocalhos Suaves", "Bloco Sonoro"]
  },
  {
    key: "improvisacao",
    label: "Improvisação",
    description: "Diálogo sonoro espontâneo onde terapeuta e paciente co-criam a paisagem acústica.",
    suggestedTechniques: [
      "Espelhamento Clínico Sonoro",
      "Diálogo Não-Verbal Pergunta-Resposta",
      "Sustentação Harmônica Estável (Grounding)",
      "Validação Emocional da Expressão Livre"
    ],
    recommendedInstruments: ["Escala Pentatônica (sem notas de tensão)", "Tambor Compartilhado", "Metalofone", "Handpan / Hang Drum"]
  },
  {
    key: "escuta",
    label: "Escuta",
    description: "Experiência receptiva direcionada para dessensibilização, relaxamento ou foco.",
    suggestedTechniques: [
      "Escuta Receptiva Guiada de Relaxamento",
      "Dessensibilização Gradual de Timbre Metálico",
      "Paisagem Sonora Imersiva (Natureza + Harmonia)",
      "Transição Sonoro-Visual Pós-Agitação"
    ],
    recommendedInstruments: ["Fones Over-Ear Acolchoados", "Bolsa de Vibroacústica / Almofada Sonora", "Chime de Vento Koshi"]
  },
  {
    key: "movimento",
    label: "Movimento",
    description: "Integração do corpo no espaço com apoio de pulsos e cadências rítmicas.",
    suggestedTechniques: [
      "Marcha Rítmica com Andamento Estável",
      "Dança Livre com Fitas e Tecidos Sensoriais",
      "Esquema Corporal Apontado pelo Som",
      "Alongamento Guiado por Melodia Fluida"
    ],
    recommendedInstruments: ["Fitas Coloridas", "Passos Sonoros", "Panderola sem Platinelas Estridentes"]
  }
];

export interface ResponseDomainDefinition {
  key: MusicTherapyResponseKey;
  label: string;
  description: string;
  descriptors: Record<number, string>;
}

export const MUSIC_THERAPY_RESPONSE_DOMAINS: ResponseDomainDefinition[] = [
  {
    key: "engajamento",
    label: "Engajamento",
    description: "Nível de motivação intrínseca, adesão ativa e tempo de permanência na atividade musical.",
    descriptors: {
      1: "1 - Mínimo: Recusa, desinteresse ou fuga ativa da atividade",
      2: "2 - Baixo: Participação passiva, necessita de incentivo contínuo",
      3: "3 - Moderado: Engaja em momentos com mediação direta do terapeuta",
      4: "4 - Alto: Adesão constante, foco e curiosidade espontânea",
      5: "5 - Pleno: Liderança, entusiasmo intrínseco e continuidade autônoma"
    }
  },
  {
    key: "tolerancia_sensorial",
    label: "Tolerância Sensorial",
    description: "Resposta do sistema auditivo e tátil aos estímulos sonoros, timbres e volumes.",
    descriptors: {
      1: "1 - Aversão: Sobrecarga sensorial acústica, cobrimento de ouvidos/choro",
      2: "2 - Hiper-reativo: Inquietação ante sons específicos, necessita pausas frequentes",
      3: "3 - Tolerável: Acomoda com volume moderado e instrumentos suaves",
      4: "4 - Boa Acomodação: Conforto em timbres diversos sem sinais de aversão",
      5: "5 - Excelente Integração: Busca e exploração prazerosa de contrastes sonoros"
    }
  },
  {
    key: "interacao",
    label: "Interação",
    description: "Reciprocidade social, contato visual mediado pelo instrumento e alternância de turnos.",
    descriptors: {
      1: "1 - Isolado: Não compartilha o espaço sonoro, foco exclusivamente solitário",
      2: "2 - Contato Breve: Olhares fugazes ou toque incidental no instrumento do terapeuta",
      3: "3 - Reciprocidade Parcial: Responde a estímulos sonoros e aceita trocas guiadas",
      4: "4 - Turnos Sustentados: Alternância rítmica clara ('eu toco, você toca')",
      5: "5 - Iniciativa Social Plena: Convida o terapeuta para tocar em conjunto e celebra a sincronia"
    }
  },
  {
    key: "comunicacao",
    label: "Comunicação",
    description: "Expressão verbal, emissão de fonemas/vocalizações melódicas ou comunicação alternativa.",
    descriptors: {
      1: "1 - Sem Resposta: Nenhuma emissão sonora ou intenção comunicativa visível",
      2: "2 - Vocalização Esparsa: Sons reflexos ou gestos pontuais sem intencionalidade clara",
      3: "3 - Tentativas Vocais/Gestuais: Acompanha refrão com balbucios ou prancha visual",
      4: "4 - Intenção Expressiva Clara: Emite palavras-chave ou modula a voz melodicamente",
      5: "5 - Linguagem Fluida: Canta frases completas ou utiliza a música como diálogo expressivo"
    }
  },
  {
    key: "autorregulacao",
    label: "Autorregulação",
    description: "Capacidade de manter a homeostase fisiológica e comportamental diante da dinâmica sonora.",
    descriptors: {
      1: "1 - Desregulado: Disparada de choro, rigidez ou crise iminente",
      2: "2 - Lenta Recuperação: Necessita contenção ambiental profunda para acalmar",
      3: "3 - Regulado com Suporte: Acalma-se rapidamente com canção de acolhimento ou pulso lento",
      4: "4 - Retorno Autônomo: Percebe a agitação e busca o instrumento relaxante por si",
      5: "5 - Homeostase Plena: Serenidade, respiração ritmada e foco harmonioso"
    }
  },
  {
    key: "comportamento",
    label: "Comportamento",
    description: "Organização postural, respeito à previsibilidade e ausência de condutas disruptivas.",
    descriptors: {
      1: "1 - Disruptivo: Atirar instrumentos, agitação motora extrema ou autoagressão",
      2: "2 - Resistente: Oposição frequente às transições de instrumentos ou atividades",
      3: "3 - Cooperativo com Apoio: Segue regras com suporte de prancha visual",
      4: "4 - Muito Cooperativo: Cuidado com os instrumentos e respeito ao término do som",
      5: "5 - Exemplar: Conduta segura, afetuosa, organizada e autônoma na sala"
    }
  }
];

/** Sessão em branco: nada vem marcado ou escrito, para o prontuário só ter o que o profissional registrou. */
export function createBlankSession(
  sessionNumber: number,
  patientName: string,
  therapist: { name: string; register?: string }
): MusicTherapySession {
  const goals = Object.fromEntries(
    MUSIC_THERAPY_GOAL_DEFINITIONS.map((def) => [
      def.key,
      { key: def.key, label: def.label, selected: false, targetFocus: def.defaultFocus, notes: "" },
    ])
  ) as MusicTherapySession["goals"];

  const interventions = Object.fromEntries(
    MUSIC_THERAPY_INTERVENTIONS.map((def) => [
      def.key,
      { key: def.key, label: def.label, applied: false, details: "", techniquesUsed: [], bpm: def.key === "ritmo" ? 72 : undefined, durationMinutes: 10 },
    ])
  ) as MusicTherapySession["interventions"];

  const observedResponses = Object.fromEntries(
    MUSIC_THERAPY_RESPONSE_DOMAINS.map((def) => [def.key, { key: def.key, label: def.label, score: 0, descriptor: "", notes: "" }])
  ) as MusicTherapySession["observedResponses"];

  const now = new Date();
  return {
    id: crypto.randomUUID(),
    sessionNumber,
    date: localDate(now),
    time: now.toTimeString().substring(0, 5),
    durationMinutes: 45,
    patientName,
    therapistName: therapist.name,
    therapistRole: "Musicoterapeuta",
    therapistRegister: therapist.register,
    contextSetting: "clinica",
    goals,
    interventions,
    observedResponses,
    evolutionSummary: "",
    interdisciplinaryAlignment: "",
    recommendationsForFamily: "",
    sensoryAlerts: "",
    status: "draft",
    version: 0,
  };
}

/** AAAA-MM-DD no fuso do aparelho (toISOString viraria o dia seguinte à noite no Brasil). */
export function localDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const isSigned = (s: MusicTherapySession): boolean => s.status === "signed" || s.status === "corrected_by_addendum";
