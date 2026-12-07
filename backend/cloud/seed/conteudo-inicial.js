// Carga inicial do blog (job blog-seed). Tudo entra como RASCUNHO: a médica
// revisa, ajusta e publica pelo painel. Os textos usam só informações que já
// estão no site (consulta, teleconsulta, o que levar); nada de orientação
// clínica nova sem a revisão dela.
//
// O job é seguro para rodar de novo: categoria ou post com o mesmo endereço
// (slug) não é criado duas vezes, e nada que já existe é alterado.

const categories = [
  { name: 'Pediatria', order: 1, description: 'Saúde, crescimento e rotina de bebês, crianças e adolescentes.' },
  { name: 'Genética médica', order: 2, description: 'Síndromes, doenças raras, aconselhamento e testes genéticos.' },
  { name: 'Desenvolvimento infantil', order: 3, description: 'Marcos do desenvolvimento, nutrição e acompanhamento.' },
  { name: 'Consultas e atendimento', order: 4, description: 'Como funcionam as consultas, a teleconsulta e o agendamento.' },
];

const REVIEW_NOTE = 'Rascunho inicial montado com os textos do site. Revise, ajuste com a sua voz e publique quando quiser.';

const posts = [
  {
    title: 'Pediatria ou genética: qual consulta marcar?',
    category: 'consultas-e-atendimento',
    tags: ['primeira consulta', 'genética', 'pediatria'],
    content: [
      'Atendemos em duas especialidades, e são consultas diferentes. Este texto ajuda a escolher a certa. Se ainda ficar em dúvida, é só perguntar pelo WhatsApp.',
      '',
      '## Pediatria',
      '',
      'A pediatria acompanha a saúde e o desenvolvimento da criança no dia a dia, do nascimento à adolescência.',
      '',
      '- Puericultura e consultas de rotina',
      '- Primeira consulta do recém-nascido',
      '- Crescimento, desenvolvimento e nutrição infantil',
      '- Acompanhamento de crianças com síndrome de Down',
      '',
      '## Genética médica',
      '',
      'A genética médica investiga condições que podem ter origem genética, em crianças e adultos, e orienta a família sobre riscos e exames.',
      '',
      '- Atraso do desenvolvimento, autismo e malformações congênitas',
      '- Síndromes, doenças raras e metabólicas hereditárias',
      '- Risco hereditário de câncer (oncogenética)',
      '- Aconselhamento genético e interpretação de testes',
      '',
      '## Ainda com dúvida?',
      '',
      'Conte pelo WhatsApp o motivo da consulta e indicamos a especialidade mais adequada. As duas também podem ser feitas por [teleconsulta](/#locais).',
    ].join('\n'),
  },
  {
    title: 'O que levar na primeira consulta',
    category: 'consultas-e-atendimento',
    tags: ['primeira consulta'],
    content: [
      'Uma boa primeira consulta começa antes de chegar ao consultório. Separar alguns documentos ajuda a aproveitar melhor o tempo juntos.',
      '',
      '## Para todas as consultas',
      '',
      '- Exames anteriores',
      '- Laudos e relatórios de outros profissionais',
      '- A lista de remédios em uso, com as doses',
      '',
      '## Na pediatria',
      '',
      'Leve também a caderneta da criança. Ela reúne vacinas, peso, altura e outras informações importantes desde o nascimento.',
      '',
      '## Na genética',
      '',
      'Ajuda muito trazer informações sobre a saúde de pais, irmãos e avós: doenças, idade em que apareceram e, se houver, resultados de testes genéticos da família.',
      '',
      '## Como é a consulta',
      '',
      'Fazemos a história clínica, o histórico familiar e um exame físico detalhado, com tempo para perguntas. Você sai com orientações claras e, quando indicado, com exames complementares e a data de retorno.',
    ].join('\n'),
  },
  {
    title: 'Como funciona a teleconsulta',
    category: 'consultas-e-atendimento',
    tags: ['teleconsulta'],
    content: [
      'A teleconsulta permite atender famílias de qualquer cidade, sem deslocamento.',
      '',
      '## Antes do horário',
      '',
      'Depois de agendar pelo WhatsApp, enviamos o link da consulta por SMS e e-mail. Separe os exames e laudos que tiver, de preferência em foto ou PDF, para mostrar durante a conversa.',
      '',
      '## Durante a consulta',
      '',
      'A consulta é por vídeo. Escolha um lugar tranquilo, com boa internet e luz no rosto. Se a consulta for de uma criança, é bom que ela esteja por perto.',
      '',
      '## Depois',
      '',
      'Quando necessário, emitimos prescrição e licença médica online.',
      '',
      '> [!importante]',
      '> A teleconsulta não substitui o atendimento de urgência. Em caso de sinais de gravidade, procure um pronto-atendimento.',
    ].join('\n'),
  },
];

module.exports = { categories, posts, REVIEW_NOTE };
