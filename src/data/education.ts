import { EducationArticle } from "../types";

export const EDUCATION_ARTICLES: EducationArticle[] = [
  {
    id: "lei_berenice_piana",
    term: "Lei Berenice Piana (Lei 12.764/2012) & Direitos PCD",
    category: "direitos",
    shortDefinition: "Lei Federal que equipara expressamente a Pessoa com Transtorno do Espectro Autista à Pessoa com Deficiência para todos os efeitos legais.",
    fullExplanation: "A Lei 12.764/2012 instituiu a Política Nacional de Proteção dos Direitos da Pessoa com Transtorno do Espectro Autista. Garante o acesso a ações e serviços de saúde, atendimento multiprofissional, medicamentos gratuitos pelo SUS, apoio escolar especializado sem custo adicional e isenções tributárias.",
    practicalTips: [
      "Apresente a Lei 12.764 em escolas e órgãos para exigir profissional de apoio escolar especializado.",
      "Plano de saúde não pode recusar nem limitar sessões de terapias prescritas pelo médico do autista.",
      "O atendimento prioritário em filas e repartições é garantido por lei federal."
    ]
  },
  {
    id: "ciptea",
    term: "CIPTEA & Carteira de Identificação da Pessoa com Autismo",
    category: "direitos",
    shortDefinition: "Documento oficial gratuito que garante prioridade de atendimento e acesso a serviços públicos e privados.",
    fullExplanation: "A CIPTEA (Lei Romeo Mion) foi criada para garantir a atenção integral e a identificação do autista em todo o território nacional. Evita constrangimentos na comprovação do direito a filas preferenciais, transporte e espaços públicos.",
    practicalTips: [
      "Solicite a CIPTEA no órgão de assistência social do seu município ou estado portando laudo médico com CID (o código do diagnóstico).",
      "Mantenha a versão digital no celular e uma cópia física com cordão de fita de girassol.",
      "Utilize para acesso a assentos reservados e prioridade em aeroportos, bancos e supermercados."
    ]
  },
  {
    id: "pei_escolar",
    term: "PEI (Plano de Ensino Individualizado) & Acomodações",
    category: "educacao",
    shortDefinition: "Planejamento pedagógico adaptado que considera as metas, habilidades e necessidades sensoriais do estudante neurodivergente.",
    fullExplanation: "O PEI é um direito assegurado pela Lei Brasileira de Inclusão (LBI - Lei 13.146/2015). Não significa simplificar o conteúdo para 'inferiorizar', mas sim oferecer caminhos alternativos de aprendizagem, provas adaptadas, tempo estendido e salas de descompressão.",
    practicalTips: [
      "Exija reuniões periódicas entre escola, família e equipe de saúde para revisão das metas do PEI.",
      "Solicite tempo adicional (geralmente 50% a mais) em provas regulares, vestibulares e ENEM.",
      "Permita o uso de abafadores de ruído e pausas sensoriais durante as aulas."
    ]
  },
  {
    id: "caa",
    term: "CAA (Comunicação Aumentativa e Alternativa)",
    category: "comunicacao",
    shortDefinition: "Métodos, pranchas de símbolos e aplicativos que auxiliam ou substituem a fala oral.",
    fullExplanation: "A CAA não impede o desenvolvimento da fala; pelo contrário, reduz a frustração de pessoas autistas não falantes ou parcialmente falantes (apraxia da fala / shutdowns), estimulando a linguagem expressiva por meio de pictogramas e síntese de voz.",
    practicalTips: [
      "Inicie com pranchas de comunicação de alta ou baixa tecnologia (como o módulo AAC do NeuroConecta).",
      "Respeite o tempo do indivíduo para selecionar os símbolos sem interromper abruptamente.",
      "Ganta que o dispositivo de comunicação esteja acessível em todos os ambientes."
    ]
  },
  {
    id: "stimming",
    term: "Stimming (Comportamento Autoestimulatório)",
    category: "conceito",
    shortDefinition: "Movimentos, sons ou repetições tácteis que ajudam a regular o sistema nervoso e expressar emoções.",
    fullExplanation: "O stimming inclui ações como balançar o corpo, estalar os dedos, mexer em objetos de textura, repetir palavras (ecolalia) ou ouvir a mesma música repetidamente. Para autistas, o stimming não é uma 'esquisitice' a ser extinta, mas uma ferramenta vital de autorregulação emocional e sensorial.",
    practicalTips: [
      "Nunca reprima o stimming inofensivo; ele previne meltdowns.",
      "Explore fidget toys, anéis giratórios ou texturas discretas para o trabalho/escola.",
      "Observe se seu stimming muda quando você está alegre, ansioso ou sobrecarregado."
    ]
  },
  {
    id: "interesses_especiais",
    term: "Interesses Especiais (Hyperfixations)",
    category: "conceito",
    shortDefinition: "Paixões intensas e focadas por tópicos específicos que trazem profunda alegria e estado de fluxo.",
    fullExplanation: "Diferente de um simples hobby, o interesse especial autista absorve a atenção de forma hiperfocada. Pode abranger história, trens, dinossauros, psicologia, linguagens, tecnologia, programas de TV ou qualquer área. É uma fonte inestimável de dopamina, bem-estar e competência.",
    practicalTips: [
      "Use seu interesse especial como recomposição de energia após dias difíceis.",
      "Conecte-se com comunidades online focadas no seu tema de interesse.",
      "Aproveite a capacidade de hiperfoco para resolver problemas complexos com excelência."
    ]
  },
  {
    id: "burnout_autista",
    term: "Burnout Autista",
    category: "conceito",
    shortDefinition: "Esgotamento crônico por tentar se adaptar a um mundo não autista sem acomodações.",
    fullExplanation: "Causado pela combinação de camuflagem social (máscara), sobrecarga sensorial contínua e excesso de demandas sem pausas. Pode levar a perda temporária de habilidades verbais ou de função executiva.",
    practicalTips: [
      "O tratamento principal do burnout autista é a redução dramática de demandas e descanso sensorial.",
      "Aprenda a dizer não a compromissos sociais dispensáveis.",
      "Não se culpe pela queda temporária de produtividade."
    ]
  },
  {
    id: "dupla_empatia",
    term: "Problema da Dupla Empatia (Damian Milton)",
    category: "conceito",
    shortDefinition: "A dificuldade de comunicação ocorre por diferenças entre estilos neurotípicos e autistas, e não por falta de empatia de um dos lados.",
    fullExplanation: "Pesquisas mostram que pessoas autistas se comunicam com enorme empatia e eficácia entre si. A falha de comunicação entre autistas e neurotípicos é uma via de mão dupla: ambos têm dificuldade em intuir o estilo do outro.",
    practicalTips: [
      "Lembre-se de que seu estilo de comunicação direta é válido e eficiente.",
      "Busque amigos e grupos neurodivergentes onde você não precise traduzir suas intenções."
    ]
  },
  {
    id: "funcao_executiva",
    term: "Disfunção Executiva & Ferramentas Visuais",
    category: "conceito",
    shortDefinition: "Dificuldade em iniciar tarefas, alternar o foco, estimar tempo e organizar etapas.",
    fullExplanation: "A função executiva é o maestro do cérebro. No autismo e TDAH, iniciar uma tarefa simples pode parecer uma montanha por causa da sobrecarga de decisões invisíveis envolvidas.",
    practicalTips: [
      "Divida tarefas em micro-passos visuais minúsculos.",
      "Use timers com contagem regressiva visual.",
      "Crie listas de verificação (checklists) curtas no NeuroConecta."
    ]
  }
];

export const MYTHS_AND_FACTS = [
  {
    myth: "Pessoas autistas não sentem empatia.",
    fact: "FATO: Pessoas autistas frequentemente sentem empatia INTENSA (hiper-empatia), mas podem expressar de forma diferente da norma social esperada."
  },
  {
    myth: "O autismo é uma condição apenas infantil.",
    fact: "FATO: Crianças autistas crescem e se tornam adultos autistas. Muitos adultos descobrem o diagnóstico tardiamente."
  },
  {
    myth: "Acomodações na escola ou concurso 'dão vantagem indevida' ao autista.",
    fact: "FATO: As acomodações (tempo extra, sala silenciosa) apenas removem barreiras sensoriais e comunicacionais, garantindo equidade e acesso justo ao direito."
  },
  {
    myth: "Todo autista tem um dom genial em matemática ou artes.",
    fact: "FATO: O autismo é um espectro amplo de perfis diversos. Nem todos têm savantismo, e todos merecem respeito independente de suas habilidades."
  },
  {
    myth: "Mulheres e meninas autistas são raras.",
    fact: "FATO: Mulheres autistas são frequentemente subdiagnosticadas porque tendem a camuflar (mascarar) seus traços sociais desde cedo."
  }
];
