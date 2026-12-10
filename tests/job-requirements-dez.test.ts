import { describe, expect, it } from "vitest";
import { affirmativeFit, affirmativeGroups } from "@/features/job-search/affirmative";
import { degreeDemand } from "@/features/job-search/education";
import { emptyJobProfileFormValues, jobProfileFormSchema, toJobProfileFormValues, toJobProfilePayload } from "@/features/job-search/profile";
import { languageExclusion, scoreJob } from "@/features/job-search/score";
import { fold } from "@/features/job-search/text";
import type { ScrapedJob, SearchProfile } from "@/features/job-search/types";
import type { Tables } from "@/types/database";

/** Trechos das vagas sugeridas em dez/2026 que passavam pelo filtro. */
const HITSS_CIENTISTA =
  "Requisitos e qualificaçõesRequisitos necessáriosEnsino superior completo em cursos de Tecnologia.Experiência com Ciência de Dados e desenvolvimento de modelos de Machine Learning.";
const HITSS_MULTICLOUD =
  "Requisitos e qualificaçõesRequisitos necessáriosFormação superior em Tecnologia da Informação ou áreas correlatas, acrescida de pós graduação em TI;Experiência em Engenharia de Dados e arquitetura de Data Lake;";
const CIT_STRATEGIST =
  "Requirements:\n\nMust-Have:\n\nFluent English Communication\n\nExperience with international clients\n\nNice to Have:\n\nFluency in Spanish";

describe("curso completo", () => {
  it.each([
    ["'em cursos de Tecnologia' não é 'em curso'", HITSS_CIENTISTA],
    ["pós-graduação pedida exige a graduação terminada", HITSS_MULTICLOUD],
    ["pós-graduação completa", "Requisitos: pós-graduação completa em dados."],
  ])("%s", (_, text) => expect(degreeDemand(fold(text))).toBe("exigido"));

  it.each([
    "Ensino superior em curso de Sistemas de Informação.",
    "Superior completo ou em curso.",
    "Diferencial: pós-graduação em dados.",
    "Formação superior em TI. Pós-graduação será um diferencial.",
  ])("não exige: %s", (text) => expect(degreeDemand(fold(text))).not.toBe("exigido"));
});

describe("inglês fluente", () => {
  const intermediate = [{ name: "Inglês", level: "intermediario" as const }];

  it("obrigatório e o currículo diz menos: sai", () => {
    expect(languageExclusion(fold(CIT_STRATEGIST), intermediate)).toBe("Pede inglês fluente: seu currículo diz intermediário");
    expect(languageExclusion(fold("Requisitos: inglês fluente."), intermediate)).not.toBeNull();
  });

  it("fica quando é diferencial, quando a pessoa tem o nível ou quando não se sabe", () => {
    expect(languageExclusion(fold("Diferenciais: inglês fluente."), intermediate)).toBeNull();
    expect(languageExclusion(fold("Nice to have: fluent English."), intermediate)).toBeNull();
    expect(languageExclusion(fold("Inglês ou espanhol fluente."), [{ name: "Espanhol", level: "fluente" }])).toBeNull();
    expect(languageExclusion(fold(CIT_STRATEGIST), [{ name: "Inglês", level: "avancado" }])).toBeNull();
    expect(languageExclusion(fold(CIT_STRATEGIST), [{ name: "Inglês", level: null }])).toBeNull();
    expect(languageExclusion(fold(CIT_STRATEGIST), null)).toBeNull();
    // Só espanhol como diferencial: nada.
    expect(languageExclusion(fold(CIT_STRATEGIST), [{ name: "Inglês", level: "fluente" }, { name: "Espanhol", level: "basico" }])).toBeNull();
  });
});

describe("vaga afirmativa", () => {
  it.each([
    ["Business Analyst Júnior - Collections | Afirmativa para PCD's", "", ["pcd"]],
    ["Estágio em Qualidade (QA) - Vaga afirmativa para pessoas negras", "", ["negras"]],
    ["Programa de Estágio Samarco", "Esta é uma edição 100% afirmativa para mulheres.", ["mulheres"]],
    ["Analista Jr", "Esta vaga é exclusiva para pessoas com deficiência.", ["pcd"]],
    ["Estágio | Exclusiva para pessoas negras e indígenas", "", ["negras", "indigenas"]],
  ])("%s", (title, text, groups) => {
    expect(affirmativeGroups(fold(title), fold(`${title} ${text}`))).toEqual(groups);
  });

  it.each([
    ["Analista de Dados", "Vaga também para PcD."],
    ["Analista de Dados", "Somos uma empresa com ações afirmativas para mulheres e pessoas negras."],
    ["Analista de Dados", "Todas as nossas vagas são elegíveis para profissionais com deficiência, equidade de gênero e raça/etnia."],
    ["Analista de Dados", "Nossas oportunidades são estendidas a pessoas com deficiência, pessoas pretas e indígenas."],
    ["Analista de Dados", "Esta vaga não é exclusiva para pessoas com deficiência."],
    ["Analista Técnico Júnior", "Por isso, todas as nossas vagas também são destinadas a profissionais com deficiência (PcD)."],
    ["Analista de Faturamento Júnior", "Todas as oportunidades da Veolia são destinadas para pessoas com deficiência e a talentos de grupos minorizados."],
  ])("não é só para um grupo: %s", (title, text) => {
    expect(affirmativeGroups(fold(title), fold(`${title} ${text}`))).toEqual([]);
  });

  it("sai se a pessoa não é do grupo, fica se é, e avisa se ela não informou", () => {
    const title = fold("Estágio em QA - Vaga afirmativa para pessoas negras");
    expect(affirmativeFit(title, title, [])).toEqual({ excluded: "Vaga afirmativa para pessoas negras", warning: null });
    expect(affirmativeFit(title, title, ["pcd"])).toEqual({ excluded: "Vaga afirmativa para pessoas negras", warning: null });
    expect(affirmativeFit(title, title, ["negras", "mulheres"])).toEqual({ excluded: null, warning: null });
    expect(affirmativeFit(title, title, null)).toEqual({
      excluded: null,
      warning: "Vaga afirmativa para pessoas negras: confira se você faz parte",
    });
    expect(affirmativeFit(fold("Analista"), fold("Analista"), [])).toEqual({ excluded: null, warning: null });
  });
});

describe("na nota da vaga", () => {
  const profile: SearchProfile = {
    roles: ["Dados"],
    keywords: [],
    excludedWords: [],
    city: null,
    state: null,
    workModels: ["presencial", "hibrido", "remoto"],
    jobTypes: ["estagio", "clt"],
    minSalaryCents: null,
    useGupy: true,
    useCompanyBoards: false,
    extraBoards: [],
    resumeSkills: [],
    resumeLanguages: [{ name: "Inglês", level: "intermediario" }],
    resumeEducation: { course: "Sistemas de Informação", status: "cursando", graduationYear: 2027, graduationMonth: 7, currentPeriod: 7 },
    resumeExperience: { months: 11 },
    affirmativeGroups: ["negras"],
  };
  const job = (title: string, text: string, extra: Partial<ScrapedJob> = {}): ScrapedJob => ({
    source: "gupy",
    externalId: "1",
    company: "Empresa",
    title,
    url: "https://empresa.gupy.io/job/1",
    location: "Remoto",
    city: null,
    state: null,
    country: null,
    workModel: "remoto",
    jobType: "clt",
    otherType: null,
    salaryCents: null,
    publishedAt: "2026-12-01",
    deadline: null,
    benefits: [],
    workload: null,
    detailUrl: null,
    text,
    ...extra,
  });
  const reason = (match: ReturnType<typeof scoreJob>) => (match.excluded ? match.reason : null);

  it("as vagas de dezembro saem pelo motivo certo", () => {
    expect(reason(scoreJob(job("22768-Cientista de Dados", HITSS_CIENTISTA), profile, "2026-12-10"))).toBe("Pede ensino superior completo");
    expect(reason(scoreJob(job("Hitss | Engenheiro de Dados Multicloud", HITSS_MULTICLOUD), profile, "2026-12-10"))).toBe(
      "Pede ensino superior completo",
    );
    expect(reason(scoreJob(job("[Job-32755] Data Strategist, Brazil", CIT_STRATEGIST), profile, "2026-12-10"))).toBe(
      "Pede inglês fluente: seu currículo diz intermediário",
    );
    expect(reason(scoreJob(job("Analista de Dados Júnior | Afirmativa para PCD's", ""), profile, "2026-12-10"))).toBe(
      "Vaga afirmativa para pessoas com deficiência",
    );
  });

  it("a vaga afirmativa do grupo da pessoa continua", () => {
    const match = scoreJob(job("Estágio em Dados - Vaga afirmativa para pessoas negras", "", { jobType: "estagio" }), profile, "2026-12-10");
    expect(match.excluded).toBe(false);
  });
});

describe("perfil: grupos de vagas afirmativas", () => {
  const base = { ...emptyJobProfileFormValues, roles: ["Dados"] };

  it("sem marcar o filtro, fica sem informar (só aviso)", () => {
    expect(toJobProfilePayload(base).affirmative_groups).toBeNull();
    expect(toJobProfilePayload({ ...base, affirmativeGroups: ["pcd"] }).affirmative_groups).toBeNull();
  });

  it("com o filtro, guarda os grupos (vazio quer dizer nenhum)", () => {
    expect(toJobProfilePayload({ ...base, affirmativeFilter: true, affirmativeGroups: ["negras", "negras"] }).affirmative_groups).toEqual([
      "negras",
    ]);
    expect(toJobProfilePayload({ ...base, affirmativeFilter: true, affirmativeGroups: [] }).affirmative_groups).toEqual([]);
    expect(jobProfileFormSchema.safeParse({ ...base, affirmativeFilter: true, affirmativeGroups: ["outro"] }).success).toBe(false);
  });

  it("volta para o formulário do mesmo jeito", () => {
    const row = { ...toJobProfilePayload(base), user_id: "u1" } as unknown as Tables<"job_profiles">;
    expect(toJobProfileFormValues({ ...row, affirmative_groups: null })).toMatchObject({ affirmativeFilter: false, affirmativeGroups: [] });
    expect(toJobProfileFormValues({ ...row, affirmative_groups: ["pcd"] })).toMatchObject({ affirmativeFilter: true, affirmativeGroups: ["pcd"] });
  });
});
