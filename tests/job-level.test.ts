import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { IMPLIED_LEVEL_PENALTY, STATED_LEVEL_PENALTY, impliedLevelFit } from "@/features/job-search/experience";
import { scoreJob } from "@/features/job-search/score";
import { fold } from "@/features/job-search/text";
import type { ScrapedJob, SearchProfile } from "@/features/job-search/types";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/vagas/${name}`, import.meta.url), "utf8");
/** Descrições reais da Gupy (dez/2026). */
const STEFANINI = fixture("gupy-engenheiro-dados-stefanini.txt");
const RENNER = fixture("gupy-cientista-dados-renner.txt");
const PACIENTE_360 = fixture("gupy-engenheiro-dados-paciente360.txt");

const TODAY = "2026-12-07";

const profile: SearchProfile = {
  roles: ["Dados", "Desenvolvimento"],
  keywords: [],
  excludedWords: [],
  city: null,
  state: null,
  workModels: ["presencial", "hibrido", "remoto"],
  jobTypes: ["clt", "estagio"],
  minSalaryCents: null,
  useGupy: true,
  useCompanyBoards: true,
  extraBoards: [],
  resumeSkills: [],
  resumeLanguages: null,
  resumeEducation: null,
  resumeExperience: null,
};

function job(title: string, text: string, overrides: Partial<ScrapedJob> = {}): ScrapedJob {
  return {
    source: "gupy",
    externalId: "1",
    company: "Empresa",
    title,
    url: "https://empresa.gupy.io/job/1",
    location: "Remoto",
    state: null,
    city: null,
    workModel: "remoto",
    jobType: "clt",
    otherType: null,
    country: "BR",
    salaryCents: null,
    publishedAt: null,
    deadline: null,
    benefits: [],
    workload: null,
    detailUrl: null,
    text,
    ...overrides,
  };
}

const fit = (title: string, text: string, options: Partial<Parameters<typeof impliedLevelFit>[2]> = {}) =>
  impliedLevelFit(fold(title), fold(text), { early: false, wantsExperienced: false, experience: null, ...options });

describe("cargo sem nível que costuma pedir experiência", () => {
  it("Stefanini, \"ENGENHEIRO DADOS\": a descrição pede profissional sênior", () => {
    expect(fit("ENGENHEIRO DADOS", STEFANINI)).toEqual({ penalty: STATED_LEVEL_PENALTY, warning: "A descrição pede nível pleno ou sênior" });
  });

  it("Renner, \"Cientista de Dados\": a descrição diz pleno", () => {
    expect(fit("Cientista de Dados", RENNER).penalty).toBe(STATED_LEVEL_PENALTY);
  });

  it("Paciente 360, \"Engenheiro de Dados\": a descrição não diz o nível", () => {
    expect(fit("Engenheiro de Dados", PACIENTE_360)).toEqual({
      penalty: IMPLIED_LEVEL_PENALTY,
      warning: "Cargo que costuma pedir experiência, e a descrição não diz que é júnior",
    });
  });

  it("não muda nada quando a vaga se diz de entrada", () => {
    expect(fit("Engenheiro de Dados", "Buscamos pessoa engenheira de dados júnior para o time.").penalty).toBe(0);
    expect(fit("Recém-Formados: Engenheiro(a) de Dados", PACIENTE_360).penalty).toBe(0);
  });

  it("não muda nada para outros cargos, estágio, quem procura pleno ou quem já tem 2 anos", () => {
    expect(fit("Analista de Dados", STEFANINI).penalty).toBe(0);
    expect(fit("Engenheiro de Dados", STEFANINI, { early: true }).penalty).toBe(0);
    expect(fit("Engenheiro de Dados", STEFANINI, { wantsExperienced: true }).penalty).toBe(0);
    expect(fit("Engenheiro de Dados", STEFANINI, { experience: { months: 30 } }).penalty).toBe(0);
    expect(fit("Engenheiro de Dados", STEFANINI, { experience: { months: 12 } }).penalty).toBe(STATED_LEVEL_PENALTY);
  });

  it("\"Senior\" como nome de empresa não conta como nível", () => {
    expect(fit("Engenheiro de Dados", "Na Senior Sistemas, você vai construir pipelines.").penalty).toBe(IMPLIED_LEVEL_PENALTY);
  });
});

describe("na nota final", () => {
  const scoreOf = (title: string, text: string, searchProfile = profile) => {
    const match = scoreJob(job(title, text), searchProfile, TODAY);
    return match.excluded ? match.reason : match.score;
  };

  it("o engenheiro de dados sem nível perde pontos e avisa; o analista não", () => {
    const analyst = scoreOf("Analista de Dados", PACIENTE_360);
    const engineer = scoreOf("Engenheiro de Dados", PACIENTE_360);
    expect(typeof analyst).toBe("number");
    expect(engineer).toBe((analyst as number) - IMPLIED_LEVEL_PENALTY);
    const match = scoreJob(job("Engenheiro de Dados", STEFANINI), profile, TODAY);
    expect(!match.excluded && match.warnings).toContain("A descrição pede nível pleno ou sênior");
  });

  it("casos reais da CI&T saem da lista de quem procura júnior", () => {
    expect(scoreOf("[Job - 30900] Master Data Developer", "")).toBe("Vaga de nível sênior");
    expect(scoreOf("Arquiteto(a) de Dados - Consultor(a)", "")).toBe("Vaga de nível sênior");
  });

  it("quem procura nível sênior continua vendo essas vagas", () => {
    const senior = { ...profile, roles: ["Engenheiro de Dados Sênior", "Arquiteto de Dados"] };
    expect(typeof scoreOf("Arquiteto(a) de Dados - Consultor(a)", "", senior)).toBe("number");
    expect(typeof scoreOf("Engenheiro de Dados", STEFANINI, senior)).toBe("number");
  });
});
