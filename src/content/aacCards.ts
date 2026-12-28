export interface AacCard {
  symbol: string;
  label: string;
  /** O que é falado, quando muda em relação ao rótulo. */
  say?: string;
}

/** Sempre à vista: servem numa emergência ou quando a fala não vem. */
export const QUICK_CARDS: AacCard[] = [
  { symbol: "✅", label: "Sim" },
  { symbol: "❌", label: "Não" },
  { symbol: "✋", label: "Pare", say: "Pare, por favor" },
  { symbol: "🆘", label: "Ajuda", say: "Preciso de ajuda" },
  { symbol: "⏸️", label: "Pausa", say: "Preciso de uma pausa" },
];

export const CARD_GROUPS: { id: string; label: string; cards: AacCard[] }[] = [
  {
    id: "frases",
    label: "Começo da frase",
    cards: [
      { symbol: "🙋", label: "Eu quero" },
      { symbol: "🙅", label: "Eu não quero" },
      { symbol: "💭", label: "Eu sinto" },
      { symbol: "📍", label: "Eu preciso" },
      { symbol: "❤️", label: "Eu gosto" },
      { symbol: "👎", label: "Eu não gosto" },
      { symbol: "❓", label: "Onde está" },
      { symbol: "🕐", label: "Quando" },
      { symbol: "🤷", label: "Não entendi" },
      { symbol: "⏳", label: "Espere", say: "Espere um pouco" },
    ],
  },
  {
    id: "necessidades",
    label: "Necessidades",
    cards: [
      { symbol: "💧", label: "Água", say: "água" },
      { symbol: "🍽️", label: "Comer", say: "comer" },
      { symbol: "🚻", label: "Banheiro", say: "ir ao banheiro" },
      { symbol: "🛏️", label: "Descansar", say: "descansar" },
      { symbol: "💊", label: "Remédio", say: "meu remédio" },
      { symbol: "🧥", label: "Casaco", say: "meu casaco" },
      { symbol: "🚿", label: "Banho", say: "tomar banho" },
      { symbol: "🏠", label: "Ir para casa", say: "ir para casa" },
    ],
  },
  {
    id: "sentimentos",
    label: "Sentimentos",
    cards: [
      { symbol: "😊", label: "Feliz", say: "alegria" },
      { symbol: "😢", label: "Triste", say: "tristeza" },
      { symbol: "😠", label: "Com raiva", say: "raiva" },
      { symbol: "😨", label: "Com medo", say: "medo" },
      { symbol: "😟", label: "Ansiedade", say: "ansiedade" },
      { symbol: "🥱", label: "Cansaço", say: "cansaço" },
      { symbol: "😌", label: "Calma", say: "calma" },
      { symbol: "😕", label: "Confusão", say: "confusão" },
    ],
  },
  {
    id: "sensorial",
    label: "Corpo e ambiente",
    cards: [
      { symbol: "🔊", label: "Muito barulho", say: "o barulho está muito alto" },
      { symbol: "💡", label: "Luz forte", say: "a luz está muito forte" },
      { symbol: "👥", label: "Muita gente", say: "tem muita gente aqui" },
      { symbol: "🎧", label: "Meus fones", say: "meus fones" },
      { symbol: "🤫", label: "Silêncio", say: "silêncio" },
      { symbol: "🚷", label: "Não me toque", say: "Não me toque, por favor" },
      { symbol: "🤕", label: "Dor", say: "dor" },
      { symbol: "🥵", label: "Calor", say: "calor" },
      { symbol: "🥶", label: "Frio", say: "frio" },
      { symbol: "🤢", label: "Enjoo", say: "enjoo" },
    ],
  },
  {
    id: "pessoas",
    label: "Pessoas e lugares",
    cards: [
      { symbol: "👩", label: "Mãe", say: "minha mãe" },
      { symbol: "👨", label: "Pai", say: "meu pai" },
      { symbol: "🧑‍🏫", label: "Professora", say: "a professora" },
      { symbol: "🧑‍⚕️", label: "Médico", say: "o médico" },
      { symbol: "🧒", label: "Amigo", say: "meu amigo" },
      { symbol: "🏫", label: "Escola", say: "a escola" },
      { symbol: "🌳", label: "Parque", say: "o parque" },
      { symbol: "🚗", label: "Carro", say: "o carro" },
    ],
  },
  {
    id: "atividades",
    label: "Atividades",
    cards: [
      { symbol: "🧩", label: "Brincar", say: "brincar" },
      { symbol: "🎵", label: "Música", say: "ouvir música" },
      { symbol: "✏️", label: "Desenhar", say: "desenhar" },
      { symbol: "📖", label: "Ler", say: "ler" },
      { symbol: "📱", label: "Celular", say: "usar o celular" },
      { symbol: "🚶", label: "Passear", say: "passear" },
      { symbol: "🔁", label: "De novo", say: "de novo" },
      { symbol: "🏁", label: "Terminei" },
    ],
  },
];

export const phraseOf = (cards: AacCard[]): string => cards.map((c) => c.say ?? c.label).join(" ");
