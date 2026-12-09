import { describe, expect, it } from "vitest";
import { profileStates } from "@/features/concursos/components/public-internships-card";
import { isInternshipNotice, parseNotice, repairAccents } from "@/features/concursos/notice-parser";
import { publicInternshipSources } from "@/features/concursos/public-internships";

const TODAY = "2026-06-01";

/** Trechos reais do Edital 02/2026 do TJMG (comarca de Brumadinho). */
const TJMG = `TRIBUNAL DE JUSTIÇA DO ESTADO DE MINAS GERAIS
EDITAL Nº 02/2026 - TJMG 1ª/BMO - COMARCA/BMO - DIREÇÃO DO FORO
SELEÇÃO PÚBLICA DE ESTUDANTES DO CURSO DE GRADUAÇÃO E PÓS- GRADUAÇÃO
EM DIREITO PARA PROVIMENTO DE VAGAS DE ESTÁGIO E FORMAÇÃO DE CADASTRO
DE RESERVA NA COMARCA DE BRUMADINHO DO ESTADO DE MINAS GERAIS.
1.2. Poderão participar da seleção pública: estudantes que cursam do 3º ao 8º período de
graduação em Direito e estudantes graduados em Direito que cursam pós-graduação.
1.5. O estagiário de graduação fará jus ao recebimento de bolsa de estágio que, atualmente,
possui o valor de R$ 2.674,32 (dois mil seiscentos e setenta e quatro reais e trinta e dois
centavos), e, também, de auxílio-transporte, em pecúnia, no valor de R$ 359,10.`;

/** Trechos reais do Edital 0485/2026 do MPMG, com os acentos como saem do PDF. */
const MPMG = `EDITAL n. º 0485/2026
Seleção pública destinada a acadêmicos de graduação em Geografia de
instituições de ensino regularmente conveniadas com a Procuradoria-Geral
de Justiça.
A Procuradoria-Geral de Justiça do Ministe\u0015rio Pu\u0015blico do Estado de Minas Gerais
(MPMG), por meio do Centro de Estudos, torna pu\u0015blico que estara,o
abertas as inscriço,es para a seleça,o pu\u0015blica de estagiários de graduação em
Geografia, nos termos deste Edital.
a) Ser estudante do curso de Geografia e estar regularmente matriculado e
frequente a partir do 5° (quinto) período em instituições conveniadas;
b) Ter disponibilidade de 6 (seis) horas dia\u0015rias, de segunda a sexta-feira;
e) Estar apto a cumprir pelo menos 6 (seis) meses de atividades de esta\u0015gio;
Central de Apoio
Técnico/Meio Ambiente, em Belo Horizonte, observando-se, para a classificaça,o,
b) O recebimento da bolsa-esta\u0015gio mensal, no valor de R$ 1.250,00 (mil,
duzentos e cinquenta reais);
c) A concessa,o de auxí\u0015lio-transporte no valor de R$ 18,00 por dia;`;

describe("edital de estágio público", () => {
  it("TJMG: período mínimo e máximo, bolsa e curso", () => {
    expect(parseNotice(TJMG, TODAY)).toMatchObject({
      roles: ["Estágio em Direito"],
      salaries: [267_432],
      internship: { minPeriod: 3, maxPeriod: 8, stipendCents: 267_432 },
    });
  });

  it("MPMG: número por extenso, tempo mínimo de estágio e acentos quebrados do PDF", () => {
    expect(parseNotice(MPMG, TODAY)).toMatchObject({
      organ: "Ministério Público do Estado de Minas Gerais",
      roles: ["Estágio em Geografia"],
      salaries: [125_000],
      internship: { minPeriod: 5, maxPeriod: null, minMonths: 6, stipendCents: 125_000 },
    });
  });

  it("estágio probatório de concurso não é seleção de estagiários", () => {
    const text = "Concurso Público nº 01/2026. Inscrições abertas. Processo seletivo com cadastro de reserva. O servidor cumprirá estágio probatório de três anos.";
    expect(isInternshipNotice(text)).toBe(false);
    expect(parseNotice(text, TODAY).internship).toBeNull();
  });

  it("só conserta acentos quando o PDF tem o defeito", () => {
    expect(repairAccents("Pu\u0015blica seleça,o")).toBe("Pública seleção");
    expect(repairAccents("Opção a,o normal")).toBe("Opção a,o normal");
  });
});

describe("páginas oficiais por estado do perfil", () => {
  it("usa os estados e as cidades do perfil, sem repetir", () => {
    const states = profileStates({ states: ["SP"], cities: ["Belo Horizonte/MG", "Contagem/MG"] });
    expect(publicInternshipSources(states).map((group) => group.uf)).toEqual(["SP", "MG"]);
    expect(publicInternshipSources([])).toEqual([]);
  });

  it("MG tem páginas conferidas; órgão sem página e outros estados ficam com a pesquisa", () => {
    const [mg, sp] = publicInternshipSources(["MG", "SP"]);
    expect(mg.official.map((source) => source.name)).toContain("Ministério Público (MPMG)");
    expect(mg.searches.map((search) => search.name)).toEqual(["Tribunal de Justiça (MG)", "Tribunal de Contas (MG)"]);
    expect(sp.official).toEqual([]);
    expect(sp.searches).toHaveLength(4);
    for (const source of mg.official) expect(source.url).toMatch(/^https:\/\//);
  });
});
