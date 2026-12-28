export interface StoryStep {
  symbol: string;
  text: string;
}

export interface SocialStory {
  id: string;
  kind: "historia" | "roteiro";
  symbol: string;
  title: string;
  summary: string;
  steps: StoryStep[];
}

/**
 * Histórias em primeira pessoa: contam o que costuma acontecer, o que posso sentir e o que posso fazer.
 * Nunca mandam aguentar desconforto nem parar movimentos que regulam.
 */
export const STORIES: SocialStory[] = [
  {
    id: "dentista", kind: "historia", symbol: "🦷", title: "Vou ao dentista",
    summary: "O que acontece na consulta e como pedir uma pausa.",
    steps: [
      { symbol: "🏥", text: "Hoje vou ao dentista. O dentista cuida dos dentes das pessoas." },
      { symbol: "🪑", text: "Primeiro eu espero em uma sala. Posso levar meu fone ou um objeto de que gosto." },
      { symbol: "💺", text: "Depois eu me sento em uma cadeira que deita. A luz pode ser forte. Posso pedir óculos escuros." },
      { symbol: "🪞", text: "O dentista olha meus dentes com um espelho pequeno. Alguns aparelhos fazem barulho." },
      { symbol: "✋", text: "Se eu precisar de uma pausa, levanto a mão. Posso combinar esse sinal antes de começar." },
      { symbol: "🏠", text: "Quando a consulta termina, eu vou embora. Posso descansar depois." },
    ],
  },
  {
    id: "medico", kind: "historia", symbol: "🩺", title: "Vou a uma consulta médica",
    summary: "Da sala de espera ao fim da consulta.",
    steps: [
      { symbol: "📅", text: "Hoje tenho uma consulta. Alguém de confiança pode ir comigo." },
      { symbol: "⏳", text: "Às vezes a espera demora. Posso ouvir música, desenhar ou esperar do lado de fora." },
      { symbol: "💬", text: "O médico faz perguntas. Posso falar, escrever, mostrar cartões ou pedir que alguém ajude." },
      { symbol: "🩺", text: "O médico pode encostar no meu braço ou no meu peito. Posso pedir que avise antes de tocar." },
      { symbol: "❓", text: "Se eu não entender, posso pedir para explicar de novo ou por escrito." },
      { symbol: "👋", text: "Quando acaba, eu me despeço do meu jeito e vou embora." },
    ],
  },
  {
    id: "cabelo", kind: "historia", symbol: "💇", title: "Vou cortar o cabelo",
    summary: "Os sons, os toques e o que pode ajudar.",
    steps: [
      { symbol: "💈", text: "Vou a um lugar onde cortam cabelo. Posso escolher um horário com menos gente." },
      { symbol: "🧣", text: "Colocam uma capa nos meus ombros. Se incomodar, posso pedir uma toalha macia." },
      { symbol: "✂️", text: "A tesoura faz um som baixo. A máquina faz um som mais alto e vibra. Posso escolher só a tesoura." },
      { symbol: "⏸️", text: "Posso pedir uma pausa quando quiser." },
      { symbol: "🪮", text: "Os cabelos cortados podem pinicar. Posso limpar o pescoço e trocar de camiseta." },
      { symbol: "✨", text: "O corte acabou. Meu cabelo está mais curto e continuo sendo eu." },
    ],
  },
  {
    id: "escola", kind: "historia", symbol: "🏫", title: "Primeiro dia na escola",
    summary: "Conhecer a sala, as pessoas e o lugar calmo.",
    steps: [
      { symbol: "🎒", text: "Hoje começo em uma escola nova. É comum sentir curiosidade ou nervosismo." },
      { symbol: "🧑‍🏫", text: "Vou conhecer minha professora ou meu professor. Essa pessoa pode me ajudar." },
      { symbol: "🗺️", text: "Posso pedir para ver a sala, o banheiro e um lugar calmo." },
      { symbol: "👧", text: "Haverá outras crianças. Posso brincar junto, ficar perto ou ficar um pouco só." },
      { symbol: "🎧", text: "O recreio pode ter muito barulho. Posso usar meu fone ou ir para o lugar calmo." },
      { symbol: "🏠", text: "No fim da aula, alguém vem me buscar. Posso contar como foi, ou contar depois." },
    ],
  },
  {
    id: "mudanca", kind: "historia", symbol: "🔄", title: "O plano mudou",
    summary: "Quando algo não acontece como eu esperava.",
    steps: [
      { symbol: "📋", text: "Eu gosto de saber o que vai acontecer. Às vezes os planos mudam." },
      { symbol: "🌧️", text: "Pode mudar por causa da chuva, do trânsito ou porque alguém ficou doente." },
      { symbol: "😟", text: "Posso ficar com raiva, triste ou nervoso. Esses sentimentos são reais." },
      { symbol: "❓", text: "Posso perguntar: o que muda? O que continua igual? O que vem agora?" },
      { symbol: "🌬️", text: "Posso me mexer, respirar no meu ritmo ou usar algo que me acalma." },
      { symbol: "✅", text: "Quando sei qual é o novo plano, fica mais fácil. Posso riscar o antigo e anotar o novo." },
    ],
  },
  {
    id: "barulho", kind: "historia", symbol: "🎆", title: "Fogos e barulhos altos",
    summary: "Para dias de festa, alarmes e obras.",
    steps: [
      { symbol: "🎉", text: "Em alguns dias as pessoas soltam fogos ou fazem festa. O barulho pode ser forte e de repente." },
      { symbol: "👂", text: "Meus ouvidos podem doer. Meu corpo pode querer se esconder. Isso faz sentido." },
      { symbol: "🎧", text: "Posso usar abafador ou fone antes de o barulho começar." },
      { symbol: "🛋️", text: "Posso ir para um cômodo mais silencioso, com alguém de confiança." },
      { symbol: "⏱️", text: "O barulho acaba. Posso perguntar mais ou menos quanto tempo falta." },
      { symbol: "🫂", text: "Depois, posso descansar até meu corpo voltar a ficar calmo." },
    ],
  },
  {
    id: "fila", kind: "historia", symbol: "🧍", title: "Esperar na fila",
    summary: "Por que existe fila e o que fazer enquanto espero.",
    steps: [
      { symbol: "🧍", text: "Às vezes muitas pessoas querem a mesma coisa. A fila mostra quem é o próximo." },
      { symbol: "↔️", text: "Deixo um espaço entre mim e a pessoa da frente. Também posso pedir espaço." },
      { symbol: "⏳", text: "Esperar pode ser chato. Posso contar, ouvir música ou mexer em um objeto." },
      { symbol: "🌻", text: "Pessoas autistas e pessoas com deficiência têm direito a atendimento prioritário. Posso pedir." },
      { symbol: "🚪", text: "Se ficar difícil, aviso quem está comigo e saio um pouco." },
    ],
  },
  {
    id: "ajuda", kind: "historia", symbol: "🙋", title: "Pedir ajuda",
    summary: "Todo mundo precisa de ajuda às vezes.",
    steps: [
      { symbol: "🧩", text: "Algumas coisas são difíceis de fazer só. Isso acontece com todo mundo." },
      { symbol: "👀", text: "Posso procurar uma pessoa de confiança." },
      { symbol: "💬", text: "Posso dizer: preciso de ajuda. Também posso mostrar um cartão ou escrever." },
      { symbol: "👉", text: "Se conseguir, mostro o que está difícil." },
      { symbol: "🔁", text: "Se a pessoa não puder agora, peço a outra ou tento de novo mais tarde." },
    ],
  },
  {
    id: "dentes", kind: "roteiro", symbol: "🪥", title: "Escovar os dentes",
    summary: "Passo a passo para fazer no seu ritmo.",
    steps: [
      { symbol: "🪥", text: "Pego a escova e a pasta." },
      { symbol: "🫛", text: "Coloco um pouco de pasta na escova." },
      { symbol: "😁", text: "Escovo os dentes da frente." },
      { symbol: "🦷", text: "Escovo os dentes de trás, dos dois lados." },
      { symbol: "💦", text: "Cuspo e enxáguo a boca." },
      { symbol: "🧼", text: "Lavo a escova e guardo." },
    ],
  },
  {
    id: "maos", kind: "roteiro", symbol: "🧼", title: "Lavar as mãos",
    summary: "Antes de comer e depois do banheiro.",
    steps: [
      { symbol: "🚰", text: "Abro a torneira e molho as mãos." },
      { symbol: "🧴", text: "Coloco sabão." },
      { symbol: "👐", text: "Esfrego as palmas, os dedos e as costas das mãos." },
      { symbol: "💧", text: "Enxáguo até sair todo o sabão." },
      { symbol: "✅", text: "Fecho a torneira e seco as mãos." },
    ],
  },
  {
    id: "sair", kind: "roteiro", symbol: "🚪", title: "Sair de casa",
    summary: "Conferir tudo antes de abrir a porta.",
    steps: [
      { symbol: "👕", text: "Visto a roupa e calço o sapato." },
      { symbol: "🎒", text: "Pego a bolsa ou a mochila." },
      { symbol: "🎧", text: "Confiro: chave, celular, documento, fone e água." },
      { symbol: "🚻", text: "Vou ao banheiro, se precisar." },
      { symbol: "🔒", text: "Apago as luzes e tranco a porta." },
    ],
  },
  {
    id: "dormir", kind: "roteiro", symbol: "🌙", title: "Hora de dormir",
    summary: "Desacelerar aos poucos.",
    steps: [
      { symbol: "📵", text: "Desligo a TV e deixo o celular longe da cama." },
      { symbol: "🛁", text: "Tomo banho e visto uma roupa confortável." },
      { symbol: "🪥", text: "Escovo os dentes." },
      { symbol: "💡", text: "Deixo a luz fraca ou apago." },
      { symbol: "🛏️", text: "Deito. Posso ouvir um som calmo ou ler um pouco." },
    ],
  },
];
