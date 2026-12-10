import { describe, expect, it } from "vitest";
import { GMAIL_QUERY } from "@/features/inbox/apps-script";
import { parseMessage } from "@/features/inbox/parser";
import { planInboxItem } from "@/features/inbox/plan";
import { reevaluate, type StoredItem } from "@/features/inbox/reevaluate";

/** Formato dos e-mails recebidos em dez/2026, com nomes e documentos trocados. */
const read = (from: string, subject: string, body: string) => parseMessage({ from, subject, body, receivedOn: "2026-12-09" });

const LINKEDIN = {
  from: "LinkedIn <jobs-noreply@linkedin.com>",
  subject: "Ana, sua candidatura foi enviada à Arko",
  body: "Sua candidatura foi enviada à Arko\r\n\r\nEngenheiro de Software\r\nArko\r\nNova Lima, MG\r\nVisualizar vaga: https://www.linkedin.com/comm/jobs/view/1/\r\n\r\nVeja vagas semelhantes\r\n\r\nDesenvolvedor(a) Fullstack Junior\r\nEY\r\nBelo Horizonte, MG",
};
const UNFINISHED = {
  from: "Viacerta Financeira <no-reply@gupy.com.br>",
  subject: "Inscrição recebida para a vaga Analista de Dados – Produtos e Estratégia Comercial",
  body: "Olá Ana, tudo bem?\n\nVocê se inscreveu na vaga *Analista de Dados – Produtos e Estratégia Comercial* ontem, mas ainda não finalizou a sua candidatura.\n\nBoa sorte!\nViacerta Financeira\nEnviado por Viacerta Financeira através da Gupy.\nVocê pode cancelar a sua inscrição na vaga por aqui.",
};
const CONCURSO = {
  from: "Instituto Ibest <www.institutoibest.org.br@selecao.net.br>",
  subject: "Confirmação de inscrição",
  body: "Prezado(a) candidato(a) *ANA SOUZA*, Confirmamos sua inscrição efetuada pela Internet com os seguintes dados abaixo: Concurso: *CONSELHO REGIONAL DE FARMÁCIA* Inscrição: *123* Cargo: *ANALISTA DE SISTEMAS* CPF: *123.456.789-09* Documento: *RG 12.345.678 PCMG MG* Data de Nascimento: *01/02/2000*",
};
const OWN = {
  from: "Ana Souza <ana@gmail.com>",
  subject: "Candidatura – Analista de Dados FSF – Ana Souza",
  body: "Olá, equipe!\n\nGostaria de me candidatar à vaga de Analista de Dados divulgada no LinkedIn. Meu currículo segue em anexo.",
};

describe("e-mails reais de dezembro", () => {
  it("LinkedIn: 'enviada à' tem empresa e cargo", () => {
    expect(read(LINKEDIN.from, LINKEDIN.subject, LINKEDIN.body)).toMatchObject({
      relevant: true, kind: "confirmacao", confidence: "alta", company: "Arko", roleTitle: "Engenheiro de Software",
    });
  });

  it("Lever: ignora o código da vaga e acha a empresa no assunto", () => {
    const body = "Hello Ana!\n\nWe received your application for [ Job - 32881 ] Data Analyst Jr, Brazil. Thank you for your interest in joining our team.\n\nRecebemos sua inscrição para [ Job - 32881 ] Data Analyst Jr, Brazil.";
    const subject = "We received your application for [ Job - 32881 ] Data Analyst Jr, Brazil at CI&T!";
    for (const from of ["CI&T <no-reply@hire.lever.co>", "no-reply@hire.lever.co"]) {
      expect(read(from, subject, body)).toMatchObject({ relevant: true, kind: "confirmacao", company: "CI&T", roleTitle: "Data Analyst Jr" });
    }
    expect(read("no-reply@hire.lever.co", subject, "")).toMatchObject({ relevant: true, kind: "confirmacao" });
  });

  it("DigAÍ: a empresa é a da vaga, não a plataforma", () => {
    const parsed = read(
      "DigAÍ <noreply@mailer.digai.ai>",
      "Falta um passo na sua candidatura para [ Job - 32881 ] Data Analyst Jr, Brazil",
      "Oi Ana, sua candidatura está quase completa.\n\nA ENTREVISTA PARA [ Job - 32881 ] Data Analyst Jr, Brazil\nCI&T -\n\nFalta a entrevista, e ela é por chat.\n\nVocê recebeu este e-mail porque começou uma candidatura para [ Job - 32881 ] Data Analyst Jr, Brazil em CI&T, pela DigAÍ.",
    );
    expect(parsed).toMatchObject({ kind: "entrevista_rh", company: "CI&T", roleTitle: "Data Analyst Jr" });
  });

  it("Sólides: 'candidatura em X na empresa Y'", () => {
    expect(
      read(
        "system@solides.com",
        "Candidatura efetuada em Estágio de TI - Desenvolvimento",
        "# Candidatura efetuada com sucesso\n\nOlá *Ana*,\n\nGostaríamos de informar que a sua candidatura em *Estágio de TI - Desenvolvimento* na empresa *Vonex Telecom* foi efetuada com sucesso.",
      ),
    ).toMatchObject({ kind: "confirmacao", confidence: "alta", company: "Vonex Telecom", roleTitle: "Estágio de TI - Desenvolvimento" });
  });

  it("InHire: 'fazer parte da Falconi' é a empresa, não o cargo", () => {
    expect(
      read(
        "falconicarreiras@ses-mail.inhire.app",
        "Recebemos sua inscrição – Processo Seletivo Falconi",
        "Olá, Ana!\n\nFicamos muito felizes em receber sua inscrição para fazer parte da Falconi. Obrigado por dar esse passo com a gente.",
      ),
    ).toMatchObject({ kind: "confirmacao", company: "Falconi", roleTitle: null });
  });

  it("em inglês, com código no fim do cargo", () => {
    expect(GMAIL_QUERY).toContain("application");
    expect(
      read(
        "Arcadis Careers <careers@recruit.arcadis.com>",
        "Thank you for your application to Arcadis",
        "Dear Ana,\n\nThanks for submitting an application for ANALISTA DE INOVACAO DIGITAL JR_6581 - 46230.",
      ),
    ).toMatchObject({ relevant: true, kind: "confirmacao", company: "Arcadis", roleTitle: "ANALISTA DE INOVACAO DIGITAL JR" });
    expect(
      read(
        "careers@sezzle.com",
        "Sezzle Application Update",
        "Dear Ana,\n\nThank you for your interest in the Junior Software Engineer (Brazil) role at Sezzle. We have decided to place your application on hold for the moment.",
      ),
    ).toMatchObject({ relevant: true, kind: "outro", company: "Sezzle", roleTitle: "Junior Software Engineer (Brazil)" });
  });

  it("candidatura não finalizada não conta como enviada", () => {
    const parsed = read(UNFINISHED.from, UNFINISHED.subject, UNFINISHED.body);
    expect(parsed).toMatchObject({
      relevant: true, kind: "outro", stage: "quero_candidatar", confidence: "media",
      company: "Viacerta Financeira", roleTitle: "Analista de Dados – Produtos e Estratégia Comercial", taskTitle: "Finalizar a candidatura",
    });
    const plan = planInboxItem(
      { kind: parsed.kind, suggested_stage: parsed.stage, company: parsed.company, role_title: parsed.roleTitle, platform: parsed.platform, task_title: parsed.taskTitle, due_date: null, received_at: "2026-12-09T00:36:35Z" },
      [],
    );
    expect(plan).toMatchObject({ action: "criar", stage: "quero_candidatar", appliedAt: null });
  });

  it("inscrição em concurso e e-mail que a própria pessoa mandou não viram vaga", () => {
    expect(read(CONCURSO.from, CONCURSO.subject, CONCURSO.body).relevant).toBe(false);
    expect(read(OWN.from, OWN.subject, OWN.body).relevant).toBe(false);
    expect(GMAIL_QUERY).toContain("-from:me");
    // A resposta da empresa, citando o e-mail da pessoa, continua valendo.
    expect(read("RH <rh@empresa.com.br>", "Re: Candidatura", "Olá! Vamos marcar uma entrevista?\n\n> Gostaria de me candidatar à vaga.").relevant).toBe(true);
  });

  it("o trecho guardado não leva documentos", () => {
    const { snippet } = read(CONCURSO.from, CONCURSO.subject, CONCURSO.body);
    expect(snippet).not.toMatch(/123\.456|12\.345\.678|01\/02\/2000/);
    expect(snippet).toContain("ANALISTA DE SISTEMAS");
  });

  it("reprovações sem as frases de sempre", () => {
    const gupy = (body: string) => read("Empresa X <no-reply@gupy.com.br>", "Obrigada pelo interesse em fazer parte do nosso time!", body);
    expect(gupy("Acreditamos que seu perfil não se alinha completamente com o que procuramos. Conhecimentos: para alguns desafios nossos...")).toMatchObject({ kind: "reprovacao", confidence: "alta" });
    expect(gupy("*O processo foi finalizado* e, após a conclusão das etapas, a seleção foi conduzida considerando critérios específicos.")).toMatchObject({ kind: "reprovacao", confidence: "media" });
    expect(gupy("Informamos que as posições que tínhamos disponíveis para Analista de Dados Jr foram fechadas.")).toMatchObject({ kind: "reprovacao", confidence: "media" });
  });
});

describe("reavaliar o que já está na caixa", () => {
  const stored = (email: { from: string; subject: string; body: string }, extra: Partial<StoredItem> = {}): StoredItem => ({
    source: "email", sender: email.from, subject: email.subject, snippet: email.body.replace(/\s+/g, " ").slice(0, 400),
    received_at: "2026-12-04T00:00:53Z", kind: "outro", suggested_stage: null, company: null, role_title: null, task_title: null, ...extra,
  });

  it("descarta avisos, concursos e e-mails próprios", () => {
    const privacy = { from: "CI&T <no-reply@hire.lever.co>", subject: "[CI&T] - Personal Data Privacy", body: "Hi Ana!" };
    for (const email of [privacy, CONCURSO, OWN]) expect(reevaluate(stored(email))).toEqual({ action: "ignorar" });
  });

  it("completa empresa e cargo mesmo só com o trecho guardado", () => {
    expect(reevaluate(stored(LINKEDIN, { kind: "confirmacao", suggested_stage: "enviada" }))).toEqual({
      action: "atualizar", patch: { company: "Arko", role_title: "Engenheiro de Software" },
    });
  });

  it("corrige a candidatura não finalizada e, na segunda vez, não muda mais nada", () => {
    const item = stored(UNFINISHED, { kind: "confirmacao", suggested_stage: "enviada" });
    const first = reevaluate(item);
    expect(first).toMatchObject({ action: "atualizar", patch: { kind: "outro", suggested_stage: "quero_candidatar", confidence: "media" } });
    if (first?.action !== "atualizar") throw new Error("esperava atualizar");
    expect(reevaluate({ ...item, ...first.patch })).toBeNull();
  });

  it("não troca o que já foi entendido nem mexe em mensagem colada", () => {
    expect(reevaluate(stored(LINKEDIN, { kind: "confirmacao", suggested_stage: "enviada", company: "Arko Ltda", role_title: "Dev" }))).toBeNull();
    expect(reevaluate(stored(OWN, { source: "colado" }))).toBeNull();
  });
});
