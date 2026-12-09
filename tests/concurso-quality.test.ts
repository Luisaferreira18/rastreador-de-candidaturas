import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findRoles, isPlausibleRole } from "@/features/concursos/notice-parser";
import { organState, scoreNotice } from "@/features/concursos/search/score";
import type { CatalogNotice, ConcursoSearchProfile } from "@/features/concursos/search/types";

const TODAY = "2026-12-07";
const MUNICIPAL = readFileSync(new URL("./fixtures/editais/municipal-atendimento-especial.txt", import.meta.url), "utf8");

describe("cargos lidos do edital", () => {
  it("a frase do atendimento especial não vira cargo (caso real)", () => {
    expect(findRoles(MUNICIPAL)).toEqual(["Professor de Educação Básica I", "Técnico de Laboratório", "Agente Administrativo"]);
  });

  it("frases e textos longos não parecem cargo; nomes longos de verdade, sim", () => {
    expect(
      isPlausibleRole("Professor de Apoio (AEE): atendimento concedido à pessoa candidata que necessite acompanhamento durante a realização"),
    ).toBe(false);
    expect(isPlausibleRole("Auditor Federal de Finanças e Controle (AFFC) - Especialidade: Tecnologia da Informação - Ciência de Dados")).toBe(true);
    expect(isPlausibleRole("Analista Judiciário - Área Judiciária - Especialidade Oficial de Justiça Avaliador Federal")).toBe(true);
  });

  it("cargo com descrição depois dos dois-pontos fica só com o nome", () => {
    expect(findRoles("Técnico em Enfermagem: atuar no hospital municipal, em escala de plantão")).toEqual(["Técnico em Enfermagem"]);
  });
});

const profile: ConcursoSearchProfile = {
  education: "superior",
  areas: ["TI"],
  roles: [],
  spheres: ["federal", "estadual", "municipal"],
  cities: ["Belo Horizonte/MG"],
  states: [],
  minSalaryCents: null,
  examBoards: [],
  acceptsRelocation: false,
};

function notice(overrides: Partial<CatalogNotice>): CatalogNotice {
  return {
    source: "dou",
    externalId: "1",
    organ: "Órgão",
    title: "Edital de abertura",
    roles: [{ title: "Técnico de Laboratório - Área: Informática", education: "tecnico" }],
    examBoard: null,
    sphere: "federal",
    salaryCents: null,
    vacancies: null,
    reserveList: false,
    city: null,
    state: null,
    noticeUrl: "https://www.in.gov.br/web/dou/-/edital-1",
    registrationUrl: null,
    publishedAt: TODAY,
    dates: [],
    excerpt: "",
    ...overrides,
  };
}

describe("nota por local, escolaridade e área", () => {
  it("técnico de laboratório em universidade e instituto federal de GO e SP: fora, para quem não aceita mudar", () => {
    expect(scoreNotice(notice({ organ: "Universidade Federal de Goiás" }), profile, TODAY)).toEqual({ excluded: true, reason: "Em outro estado" });
    expect(scoreNotice(notice({ organ: "Instituto Federal de Educação, Ciência e Tecnologia de São Paulo" }), profile, TODAY)).toEqual({
      excluded: true,
      reason: "Em outro estado",
    });
  });

  it("quem aceita mudar continua vendo, com nota menor", () => {
    const match = scoreNotice(notice({ organ: "Universidade Federal de Goiás" }), { ...profile, acceptsRelocation: true }, TODAY);
    expect(match).toMatchObject({ excluded: false });
    if (!match.excluded) expect(match.score).toBeLessThan(80);
  });

  it("no mesmo estado sem a cidade: fica, com aviso para conferir a lotação", () => {
    const match = scoreNotice(notice({ organ: "Universidade Federal de Minas Gerais" }), profile, TODAY);
    expect(match).toMatchObject({ excluded: false, warnings: expect.arrayContaining(["Confira a cidade de lotação no edital"]) });
  });

  it("nível técnico avisa do curso técnico e vale menos para quem tem outra escolaridade", () => {
    const technician = scoreNotice(notice({ organ: "Universidade Federal de Minas Gerais" }), profile, TODAY);
    const graduate = scoreNotice(
      notice({ organ: "Universidade Federal de Minas Gerais", roles: [{ title: "Analista de Tecnologia da Informação", education: "superior" }] }),
      profile,
      TODAY,
    );
    expect(technician).toMatchObject({ warnings: expect.arrayContaining(["Exige curso técnico na área: confira se você tem"]) });
    if (!technician.excluded && !graduate.excluded) expect(technician.score).toBeLessThan(graduate.score);
  });

  it("órgão nacional não tem estado; os ligados a um lugar, sim", () => {
    expect(organState({ organ: "Controladoria-Geral da União", title: null })).toBeNull();
    expect(organState({ organ: "Instituto Federal Goiano", title: null })).toBe("GO");
    expect(organState({ organ: "Instituto Federal do Sul de Minas Gerais (IFSULDEMINAS)", title: null })).toBe("MG");
    expect(organState({ organ: "Universidade Federal Fluminense", title: null })).toBe("RJ");
    expect(organState({ organ: "Universidade Federal do Pará", title: null })).toBe("PA");
    expect(organState({ organ: "Universidade Federal da Paraíba", title: null })).toBe("PB");
    expect(organState({ organ: "Universidade Federal de Mato Grosso do Sul", title: null })).toBe("MS");
  });

  it("\"Desenvolvimento\" sozinho não é TI", () => {
    const childcare = notice({
      organ: "Universidade Federal de Minas Gerais",
      roles: [{ title: "Técnico de Laboratório - Área: Desenvolvimento Infantil", education: "tecnico" }],
    });
    expect(scoreNotice(childcare, profile, TODAY)).toEqual({ excluded: true, reason: "Cargo fora do perfil" });
  });

  it("frase guardada como cargo no catálogo antigo não gera sugestão", () => {
    const old = notice({
      sphere: "municipal",
      city: "Belo Horizonte",
      state: "MG",
      roles: [{ title: "Professor de Apoio (AEE): Atendimento Concedido À Pessoa Candidata Que Necessite Acompanhamento", education: null }],
    });
    expect(scoreNotice(old, { ...profile, areas: [], roles: ["Professor"] }, TODAY)).toEqual({ excluded: true, reason: "Cargo fora do perfil" });
  });
});
