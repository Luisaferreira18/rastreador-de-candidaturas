import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { internshipFit, internshipRequirements } from "@/features/job-search/internship";
import { scoreJob } from "@/features/job-search/score";
import { fold } from "@/features/job-search/text";
import type { ResumeEducation, ScrapedJob, SearchProfile } from "@/features/job-search/types";

/** Vaga real: Lima Lobato Colen, "Estágio em Tecnologia, Automação e IA" (Gupy, dez/2026). */
const LIMA_LOBATO = readFileSync(new URL("./fixtures/vagas/gupy-estagio-lima-lobato-colen.txt", import.meta.url), "utf8");
const TODAY = "2026-12-07";

/** Estudante que se forma em jul/2027 e está no 7º período. */
const STUDENT: ResumeEducation = {
  course: "Sistemas de Informação",
  status: "cursando",
  graduationYear: 2027,
  graduationMonth: 7,
  currentPeriod: 7,
};
const read = (text: string) => internshipRequirements(fold(text));
const fit = (text: string, education: ResumeEducation | null = STUDENT, jobType: "estagio" | "clt" = "estagio") =>
  internshipFit(fold(text), jobType, education, TODAY);

/** Os trechos abaixo vieram de 230 estágios reais da Gupy (dez/2026). */
describe("o que o estágio pede", () => {
  it.each([
    ["Cursando Sistemas de Informação, com previsão de formação de, no mínimo, 12 meses.", 12],
    ["Ter disponibilidade para estagiar por, pelo menos, 12 meses, ou seja, previsão de formação a partir de jan/2028.", 12],
    ["Disponibilidade para estagiar pelo período de 12 meses;", 12],
    ["Matrícula ativa e disponibilidade para estagiar por 1 ou 2 anos, com conclusão da graduação entre janeiro/2028 e janeiro/2029;", 12],
    ["Faltando no mínimo 1 ano para a formatura.", 12],
  ])("tempo mínimo: %s", (text, months) => {
    expect(read(text).minMonths).toBe(months);
  });

  it("desejável fica separado, e idade não é tempo de estágio", () => {
    expect(read("Inglês intermediário; desejável disponibilidade para estagiar por 02 anos;")).toMatchObject({ minMonths: 24, minMonthsSoft: true });
    expect(read("Residir em Imbé; ter no mínimo 16 anos.").minMonths).toBeNull();
    expect(read("Disponibilidade para estagiar 6 horas por dia.").minMonths).toBeNull();
  });

  it.each([
    ["Previsão de conclusão da graduação a partir de 06/2028.", { year: 2028, month: 6 }, null],
    ["Cursando Pedagogia, com conclusão prevista a partir de dezembro de 2027.", { year: 2027, month: 12 }, null],
    ["Formação prevista a partir de 12/2028;", { year: 2028, month: 12 }, null],
    ["Com previsão de conclusão a partir de junho/2028.", { year: 2028, month: 6 }, null],
    ["Previsão de formatura entre dezembro de 2029 e dezembro de 2030;", { year: 2029, month: 12 }, { year: 2030, month: 12 }],
    ["Previsão de conclusão do curso entre o 2º semestre de 2027 e o 1º semestre de 2029.", { year: 2027, month: 7 }, { year: 2029, month: 6 }],
  ])("formatura com mês: %s", (text, from, to) => {
    expect(read(text)).toMatchObject({ graduationFrom: from, graduationTo: to });
  });

  it("documento e número de lei não viram data de formatura (vaga real de tutor)", () => {
    expect(
      read("Documentação: diploma ou certidão de conclusão da escolaridade; certidão conforme Lei nº 14.811/2024."),
    ).toMatchObject({ graduationFrom: null, graduationTo: null });
  });

  it("formatura só com o ano fica para a regra de formação", () => {
    expect(read("Previsão de formatura a partir de 2028.")).toMatchObject({ graduationFrom: null, graduationTo: null });
  });

  it.each([
    ["Cursando Publicidade, Relações Públicas ou Marketing, a partir do 3º período;", 3, null],
    ["Ciência da Computação ou áreas afins, a partir do 4 período;", 4, null],
    ["Cursando a partir do 3º semestre período noturno;", 3, null],
    ["Estudante de Educação Física (bacharelado) a partir do 4º período.", 4, null],
    ["Cursando do 4º ao 7º semestre de Administração.", 4, 7],
    ["Estar no 5º semestre ou mais.", 5, null],
  ])("período: %s", (text, min, max) => {
    expect(read(text)).toMatchObject({ minPeriod: min, maxPeriod: max });
  });
});

describe("o estágio combina com a formatura e o período da pessoa?", () => {
  it("Lima Lobato Colen pede 12 meses: quem se forma em jul/2027 sai da lista", () => {
    expect(fit(LIMA_LOBATO).excluded).toBe("Pede 1 ano de estágio antes da formatura: a sua é em jul/2027");
    expect(fit(LIMA_LOBATO, { ...STUDENT, graduationYear: 2028, graduationMonth: 6 }).excluded).toBeNull();
  });

  it("sem o mês, só sai quando nem dezembro dá tempo; se depender do mês, avisa", () => {
    const yearOnly = { ...STUDENT, graduationMonth: null };
    expect(fit("Disponibilidade para estagiar por 2 anos.", yearOnly).excluded).toBe(
      "Pede 2 anos de estágio antes da formatura: a sua é em 2027",
    );
    // Formatura em 2027 pode ser em dezembro: aí dá 12 meses.
    expect(fit(LIMA_LOBATO, yearOnly)).toEqual({
      excluded: null,
      warnings: ['Pede 1 ano de estágio antes da formatura: informe o mês da sua em "Corrigir" para conferir'],
    });
    expect(fit(LIMA_LOBATO, { ...yearOnly, graduationYear: 2028 })).toEqual({ excluded: null, warnings: [] });
  });

  it("tempo desejável vira aviso", () => {
    expect(fit("Desejável disponibilidade para estagiar por 02 anos.")).toEqual({
      excluded: null,
      warnings: ["Pede 2 anos de estágio antes da formatura: a sua é em jul/2027 (desejável)"],
    });
  });

  it("formatura com mês fora do pedido sai da lista", () => {
    expect(fit("Previsão de conclusão da graduação a partir de 06/2028.").excluded).toBe(
      "Pede formatura a partir de jun/2028, e a sua é em jul/2027",
    );
    expect(fit("Formatura até dez/2027.").excluded).toBeNull();
  });

  it("período abaixo do pedido sai; acima do máximo também", () => {
    expect(fit("A partir do 3º período.", { ...STUDENT, currentPeriod: 2 }).excluded).toBe("Pede a partir do 3º período: você está no 2º");
    expect(fit("Cursando do 2º ao 5º semestre.").excluded).toBe("Pede até o 5º período: você está no 7º");
    expect(fit("A partir do 3º período.").excluded).toBeNull();
  });

  it("não vale para CLT, para quem já se formou nem sem currículo", () => {
    expect(fit(LIMA_LOBATO, STUDENT, "clt").excluded).toBeNull();
    expect(fit(LIMA_LOBATO, { ...STUDENT, status: "concluido" }).excluded).toBeNull();
    expect(fit(LIMA_LOBATO, null).excluded).toBeNull();
  });
});

describe("na nota", () => {
  const profile: SearchProfile = {
    roles: ["Estágio em Tecnologia"],
    keywords: [],
    excludedWords: [],
    city: null,
    state: null,
    workModels: ["presencial", "hibrido", "remoto"],
    jobTypes: ["estagio"],
    minSalaryCents: null,
    useGupy: true,
    useCompanyBoards: true,
    extraBoards: [],
    resumeSkills: [],
    resumeLanguages: null,
    resumeEducation: STUDENT,
    resumeExperience: null,
  };
  const job: ScrapedJob = {
    source: "gupy",
    externalId: "12938763",
    company: "Lima Lobato Colen",
    title: "Estágio em Tecnologia, Automação e IA",
    url: "https://limalobatocolen.gupy.io/job/1",
    location: "Belo Horizonte, MG",
    state: "MG",
    city: "Belo Horizonte",
    workModel: "remoto",
    jobType: "estagio",
    otherType: null,
    country: "BR",
    salaryCents: null,
    publishedAt: null,
    deadline: null,
    benefits: [],
    workload: null,
    detailUrl: null,
    text: LIMA_LOBATO,
  };

  it("o caso real sai da lista com o motivo", () => {
    expect(scoreJob(job, profile, TODAY)).toEqual({
      excluded: true,
      reason: "Pede 1 ano de estágio antes da formatura: a sua é em jul/2027",
    });
  });
});
