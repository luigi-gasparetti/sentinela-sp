const questions: { question: string; answer: string }[] = [
  {
    question: 'O que são dengue, zika e chikungunya?',
    answer:
      'São doenças transmitidas pela picada de mosquitos. Podem causar febre, dor no corpo, dor de cabeça e manchas na pele. Os médicos chamam esse grupo de “arboviroses”.',
  },
  {
    question: 'O que é “caso notificado”?',
    answer:
      'É um caso que uma unidade de saúde registrou e comunicou à vigilância. Um caso notificado pode ainda estar em investigação, por isso não é o mesmo que um diagnóstico confirmado.',
  },
  {
    question: 'O que é “semana epidemiológica” (SE)?',
    answer:
      'É a forma que a saúde pública usa para contar as semanas do ano, de domingo a sábado. A SE 01 é a primeira semana do ano.',
  },
  {
    question: 'O que é UBS?',
    answer:
      'UBS significa Unidade Básica de Saúde, o “posto de saúde”. É o primeiro lugar para buscar atendimento quando não há sinais de alerta.',
  },
  {
    question: 'O que são sinais de alerta?',
    answer:
      'São sintomas que podem indicar que a doença está piorando, como dor forte na barriga, vômitos que não param, sangramento ou muita sonolência. Se aparecerem, procure um pronto-socorro ou UPA. Em emergência, ligue 192 (SAMU).',
  },
  {
    question: 'Por que alguns números aparecem como “Oculto”?',
    answer:
      'Quando há de 1 a 4 casos, o número é escondido para que ninguém possa ser identificado. Isso protege a privacidade das pessoas.',
  },
  {
    question: 'Esta ferramenta faz diagnóstico?',
    answer:
      'Não. Ela só mostra uma orientação sobre onde buscar atendimento. Somente um profissional de saúde pode avaliar você.',
  },
];

export function Faq() {
  return (
    <section className="faq" id="duvidas" aria-labelledby="faq-title">
      <div className="faq__content">
        <p className="eyebrow">LINGUAGEM SIMPLES</p>
        <h2 id="faq-title">Dúvidas frequentes</h2>
        <div className="faq__list">
          {questions.map(({ question, answer }) => (
            <details className="faq__item" key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
