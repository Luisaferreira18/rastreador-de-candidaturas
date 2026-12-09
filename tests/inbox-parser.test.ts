import { describe, expect, it } from "vitest";
import { extractDueDate, parseMessage, parseSender } from "@/features/inbox/parser";

const ON = "2026-10-20";

describe("leitura de mensagens de processos seletivos", () => {
  it("confirmação da Gupy: cria a vaga com empresa e cargo", () => {
    const parsed = parseMessage({
      from: "Nuvem Pay <noreply@gupy.io>",
      subject: "Recebemos sua candidatura para a vaga de Estágio em Dados",
      body:
        "Olá, Ana! Recebemos sua candidatura para a vaga de Estágio em Dados na Nuvem Pay. " +
        "Nas próximas etapas, você poderá ser convidada para testes online e entrevistas.\n\n" +
        "Equipe de Recrutamento da Nuvem Pay",
      receivedOn: ON,
    });
    expect(parsed).toMatchObject({
      relevant: true,
      kind: "confirmacao",
      stage: "enviada",
      confidence: "alta",
      company: "Nuvem Pay",
      roleTitle: "Estágio em Dados",
      platform: "gupy",
      dueDate: null,
    });
  });

  it("confirmação do LinkedIn", () => {
    const parsed = parseMessage({
      from: "LinkedIn <jobs-noreply@linkedin.com>",
      subject: "Ana, sua candidatura foi enviada para Banco Aurora",
      body: "Sua candidatura foi enviada para Banco Aurora\nEstágio em Engenharia de Software\nSão Paulo, SP",
      receivedOn: ON,
    });
    expect(parsed).toMatchObject({ kind: "confirmacao", confidence: "alta", company: "Banco Aurora", platform: "linkedin" });
  });

  it("reprovação com frase clara: confiança alta", () => {
    const parsed = parseMessage({
      from: "Recrutamento Quantum Bank <talentos@quantumbank.com.br>",
      subject: "Atualização sobre o processo seletivo",
      body:
        "Olá! Agradecemos seu interesse na vaga de Trainee em Segurança da Informação. " +
        "Infelizmente, optamos por seguir com outros candidatos neste momento.",
      receivedOn: ON,
    });
    expect(parsed).toMatchObject({
      kind: "reprovacao",
      stage: "reprovada",
      confidence: "alta",
      company: "Quantum Bank",
      roleTitle: "Trainee em Segurança da Informação",
      platform: "site_empresa",
    });
  });

  it("'aprovado para a próxima etapa' é avanço (teste), não aprovação final", () => {
    const parsed = parseMessage({
      from: "Casa Viva Varejo via Gupy <noreply@gupy.io>",
      subject: "Você avançou! Próxima etapa: teste online",
      body:
        "Parabéns! Você foi aprovado(a) para a próxima etapa do processo seletivo da Casa Viva Varejo: " +
        "o teste online de lógica. Faça o teste até 25/10, às 23h59.",
      receivedOn: ON,
    });
    expect(parsed).toMatchObject({
      kind: "teste",
      stage: "teste_online",
      confidence: "media",
      company: "Casa Viva Varejo",
      dueDate: "2026-10-25",
      taskTitle: "Fazer o teste online",
    });
  });

  it("convite para entrevista com data por extenso", () => {
    const parsed = parseMessage({
      from: "Carla Souza <carla.souza@lumensaude.com.br>",
      subject: "Convite para entrevista - Lumen Saúde",
      body:
        "Oi, Ana, tudo bem? Gostaria de agendar uma conversa com você sobre a vaga de Estágio em Produto. " +
        "Você tem disponibilidade no dia 28 de outubro, às 14h?",
      receivedOn: ON,
    });
    expect(parsed).toMatchObject({
      kind: "entrevista_rh",
      company: "Lumen Saúde",
      roleTitle: "Estágio em Produto",
      dueDate: "2026-10-28",
      taskTitle: "Entrevista com o RH",
    });
  });

  it("entrevista técnica e case", () => {
    expect(
      parseMessage({
        subject: "Próxima etapa: entrevista técnica com o time de dados",
        body: "Sua entrevista técnica ficou agendada para 30/10 às 10h.",
        receivedOn: ON,
      }),
    ).toMatchObject({ kind: "entrevista_tecnica", stage: "entrevista_tecnica", dueDate: "2026-10-30" });

    expect(
      parseMessage({
        from: "Verde Agro Tech <talentos@verdeagro.com.br>",
        subject: "Desafio técnico - Verde Agro Tech",
        body: "Segue o case para a próxima etapa. Entregue até sexta-feira, 24/10.",
        receivedOn: ON,
      }),
    ).toMatchObject({ kind: "dinamica", stage: "dinamica_case", company: "Verde Agro Tech", dueDate: "2026-10-24" });
  });

  it("proposta e aprovação final", () => {
    expect(
      parseMessage({
        subject: "Proposta",
        body:
          "Temos uma proposta para você! Segue a carta oferta para a posição de Estágio em Produto na Lumen Saúde. " +
          "Pedimos retorno até 29/10.",
        receivedOn: ON,
      }),
    ).toMatchObject({ kind: "proposta", stage: "proposta", company: "Lumen Saúde", roleTitle: "Estágio em Produto", dueDate: "2026-10-29" });

    expect(
      parseMessage({
        subject: "Bem-vindo(a)!",
        body:
          "Parabéns! Você foi aprovado para a vaga de Estágio em Desenvolvimento Mobile. " +
          "Seja bem-vindo ao time Kappa Educação! Envie os documentos para admissão até 05/11.",
        receivedOn: ON,
      }),
    ).toMatchObject({ kind: "aprovacao", stage: "aprovada", company: "Kappa Educação", dueDate: "2026-11-05" });
  });

  it("mensagem colada do WhatsApp", () => {
    const parsed = parseMessage({
      body:
        "Oi Ana! Aqui é a Júlia, do RH da Trilha Mobilidade. Você passou para a próxima fase! " +
        "Queremos marcar uma entrevista com o gestor na quinta, dia 23/10 às 15h. Pode ser?",
      receivedOn: ON,
    });
    expect(parsed).toMatchObject({
      kind: "entrevista_tecnica",
      company: "Trilha Mobilidade",
      dueDate: "2026-10-23",
      platform: null,
    });
  });

  it("vale a próxima etapa, não a que já passou", () => {
    expect(
      parseMessage({
        body: "Oi Ana! Seu case ficou ótimo! Queremos marcar uma entrevista com o gestor no dia 30/10 às 9h. Pode ser?",
        receivedOn: ON,
      }),
    ).toMatchObject({ kind: "entrevista_tecnica", dueDate: "2026-10-30" });

    expect(
      parseMessage({
        body: "Recebemos o resultado do seu teste online. A próxima etapa será uma dinâmica de grupo no dia 05/11.",
        receivedOn: ON,
      }),
    ).toMatchObject({ kind: "dinamica", dueDate: "2026-11-05" });

    // Sem pistas de "próxima etapa", vale a primeira etapa citada.
    expect(
      parseMessage({
        subject: "Convite",
        body: "Você está convidada para o teste online até 25/10. Depois, os aprovados seguem para entrevistas.",
        receivedOn: ON,
      }),
    ).toMatchObject({ kind: "teste" });
  });

  it("'infelizmente' sozinho não vira reprovação se a mensagem é sobre entrevista", () => {
    const parsed = parseMessage({
      body: "Infelizmente não conseguimos falar com você por telefone. Podemos agendar a entrevista para amanhã?",
      receivedOn: ON,
    });
    expect(parsed).toMatchObject({ kind: "entrevista_rh", dueDate: "2026-10-21" });
  });

  it("'não poderemos seguir com a sua candidatura' é reprovação certa", () => {
    const parsed = parseMessage({
      subject: "Retorno do processo seletivo",
      body: "Agradecemos a participação. Infelizmente, não poderemos seguir com a sua candidatura.",
      receivedOn: ON,
    });
    expect(parsed).toMatchObject({ kind: "reprovacao", confidence: "alta" });
  });

  it("ignora alertas de vagas e e-mails sem relação com processos", () => {
    expect(
      parseMessage({
        from: "LinkedIn Vagas <jobalerts-noreply@linkedin.com>",
        subject: "10 novas vagas de Estágio em Dados em São Paulo",
        body: "Confira as vagas que combinam com seu perfil. Entrevista com quem contrata, salários e mais.",
        receivedOn: ON,
      }).relevant,
    ).toBe(false);
    expect(
      parseMessage({ subject: "Sua fatura chegou", body: "O valor da sua fatura é R$ 120,00.", receivedOn: ON }).relevant,
    ).toBe(false);
  });

  it("ignora convites de rede, marketing e sugestões de vaga, mesmo com palavras de processo", () => {
    const noise = [
      {
        from: "Gabriel via LinkedIn <invitations@linkedin.com>",
        subject: "Você recebeu um convite",
        body: "Gabriel, Estagiário de TI da Zenet aguarda sua resposta. Olá, Luisa. Eu gostaria de fazer parte da sua rede profissional. Recrutador.",
      },
      {
        from: "LinkedIn <linkedin@em.linkedin.com>",
        subject: "Luisa, agradecemos sua participação no LinkedIn",
        body: "Aproveite sua demonstração gratuita. Prepare-se para a entrevista com o Premium.",
      },
      {
        from: "Catho <sugestaovagas@catho.com.br>",
        subject: "Luisa, chegou a sua vaga do dia (03/11) para Estágio de TI",
        body: "Oportunidade de emprego na sua região. Candidate-se à vaga de Estágio de TI.",
      },
      {
        from: "Catho <avisovagas@catho.com.br>",
        subject: "Seu próximo desafio profissional como TI chegou",
        body: "Empresas contratando na sua região. Ver todos os resultados deste aviso.",
      },
      {
        from: "Ticketmaster <contato@email.ticketmaster.com.br>",
        subject: "Uma seleção especial para quem ama viver grandes momentos",
        body: "Shows e eventos perto de você.",
      },
    ];
    for (const message of noise) expect(parseMessage({ ...message, receivedOn: ON }).relevant, message.subject).toBe(false);
  });

  it("e-mail da DigAI: o código e o cargo da vaga não viram empresa", () => {
    const parsed = parseMessage({
      from: '"DigAI" <noreply@mailer.digai.ai>',
      subject: "Falta um passo na sua candidatura para 12778250 - Cientista de Dados | Machine Learning, NLP & IA Generativa",
      body: "Oi Luísa, sua candidatura está quase completa. A ENTREVISTA PARA 12778250 - Cientista de Dados | Machine Learning, NLP & IA Generativa Stefanini - 1 - Candidatura: feita 2 - Entrevista: você está aqui",
      receivedOn: ON,
    });
    expect(parsed).toMatchObject({ relevant: true, kind: "entrevista_rh", roleTitle: "Cientista de Dados", company: null });
  });

  it("Gupy: o cargo vem de 'referente à vaga' e teste pendente é etapa de teste", () => {
    const gupy = (company: string, subject: string, role: string, text: string) =>
      parseMessage({
        from: `${company} <no-reply@gupy.com.br>`,
        subject,
        body: `| | # ${company} ## 12848395 - ${role} |

Nova mensagem referente à vaga ${role}:

Olá, Luísa!

${text}`,
        receivedOn: ON,
      });
    expect(
      gupy("Bancorbrás", "Luísa, você tem pendências na plataforma!", "ANALISTA DE DADOS JUNIOR", "Identificamos que você possui* teste(s) pendente(s)* no processo seletivo da vaga ANALISTA DE DADOS JUNIOR."),
    ).toMatchObject({ relevant: true, kind: "teste", company: "Bancorbrás", roleTitle: "ANALISTA DE DADOS JUNIOR" });
    expect(
      gupy("Lanlink", "Luísa, você foi aprovado nos testes online!", "Analista de Banco de Dados Jr - Remoto", "Parabéns! Você foi aprovado nos testes online para a vaga Analista de Banco de Dados Jr - Remoto!"),
    ).toMatchObject({ relevant: true, kind: "teste", company: "Lanlink", roleTitle: "Analista de Banco de Dados Jr - Remoto" });
  });

  it("recrutador escrevendo pelo LinkedIn continua valendo", () => {
    const parsed = parseMessage({
      from: "Marina Souza via LinkedIn <messages-noreply@linkedin.com>",
      subject: "Vamos marcar uma entrevista?",
      body: "Oi, Luisa! Gostaria de agendar uma entrevista para a vaga de Estágio em Dados.",
      receivedOn: ON,
    });
    expect(parsed).toMatchObject({ relevant: true, kind: "entrevista_rh" });
  });

  it("mensagem sobre a vaga sem etapa clara vira 'outro' para você decidir", () => {
    const parsed = parseMessage({
      subject: "Sobre sua candidatura",
      body: "Olá! Estamos analisando os perfis e em breve daremos retorno.",
      receivedOn: ON,
    });
    expect(parsed).toMatchObject({ relevant: true, kind: "outro", stage: null, confidence: "baixa" });
  });

  it("recorta o nome da empresa e usa o domínio quando quem escreve é uma pessoa", () => {
    expect(
      parseMessage({
        body: "Recebemos sua inscrição no processo seletivo da Nuvem Pay e gostaríamos de agradecer.",
        receivedOn: ON,
      }).company,
    ).toBe("Nuvem Pay");
    expect(
      parseMessage({
        from: "Pedro Lima <pedro@pontefintech.com>",
        subject: "Entrevista",
        body: "Podemos conversar amanhã?",
        receivedOn: ON,
      }).company,
    ).toBe("Pontefintech");
  });
});

describe("mensagens da Gupy com convite para ver outras vagas no rodapé", () => {
  const gupy = (text: string) => ({
    from: "Grupo Exemplo <no-reply@gupy.com.br>",
    subject: "[Grupo Exemplo] Obrigada pelo interesse em fazer parte do nosso time!",
    body: [
      "| | # Grupo Exemplo ## - Desenvolvedor Python |",
      "Nova mensagem referente à vaga Desenvolvedor Python :",
      text,
      "Se quiser acompanhar novas vagas e continuar participando de nossos processos, visite nossa página de Carreiras.",
    ].join("\n\n"),
    receivedOn: ON,
  });

  it("“optamos por não avançar com sua candidatura” é reprovação", () => {
    expect(parseMessage(gupy("Neste momento, optamos por não avançar com sua candidatura para as próximas etapas."))).toMatchObject({
      relevant: true,
      kind: "reprovacao",
      confidence: "alta",
      company: "Grupo Exemplo",
      roleTitle: "Desenvolvedor Python",
    });
  });

  it("sem frase conhecida, a mensagem sobre a vaga ainda chega para conferir", () => {
    expect(parseMessage(gupy("Agradecemos o seu contato e voltamos em breve."))).toMatchObject({ relevant: true, kind: "outro" });
  });

  it("“optamos por não” fazer outra coisa não é reprovação", () => {
    expect(parseMessage(gupy("Optamos por não avançar com o prazo: ele continua o mesmo.")).kind).not.toBe("reprovacao");
  });
});

describe("datas", () => {
  it("entende vários formatos e ignora datas passadas", () => {
    expect(extractDueDate("Faça até 25/10", ON)).toBe("2026-10-25");
    expect(extractDueDate("Prazo: 03/11/2026", ON)).toBe("2026-11-03");
    expect(extractDueDate("no dia 3 de novembro", ON)).toBe("2026-11-03");
    expect(extractDueDate("responda em até 2 dias", ON)).toBe("2026-10-22");
    expect(extractDueDate("Sua candidatura de 10/10 foi recebida", ON)).toBeNull();
    expect(extractDueDate("Sem datas aqui", ON)).toBeNull();
  });

  it("janeiro citado em dezembro é do ano seguinte", () => {
    expect(extractDueDate("Entrevista dia 05/01", "2026-12-20")).toBe("2027-01-05");
  });

  it("separa nome e e-mail do remetente", () => {
    expect(parseSender('"Banco Aurora via Gupy" <noreply@gupy.io>')).toEqual({
      name: "Banco Aurora via Gupy",
      email: "noreply@gupy.io",
      domain: "gupy.io",
    });
    expect(parseSender("rh@empresa.com.br")).toEqual({ name: null, email: "rh@empresa.com.br", domain: "empresa.com.br" });
  });
});
