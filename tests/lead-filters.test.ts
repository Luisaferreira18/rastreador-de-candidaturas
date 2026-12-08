import { describe, expect, it } from "vitest";
import type { JobLead } from "@/features/job-search/lead";
import { DEFAULT_LEAD_FILTERS, filterLeads } from "@/features/job-search/lead-filters";

function lead(partial: Partial<JobLead> & { id: string }): JobLead {
  return {
    user_id: "u",
    source: "gupy",
    external_id: partial.id,
    company: "Stone",
    title: "Estágio em Dados",
    url: `https://stone.gupy.io/job/${partial.id}`,
    location: "São Paulo, SP",
    work_model: "hibrido",
    job_type: "estagio",
    salary_cents: null,
    benefits: [],
    workload: null,
    published_at: null,
    deadline: null,
    score: 80,
    reasons: [],
    warnings: [],
    status: "nova",
    application_id: null,
    found_at: "2026-11-20T09:00:00Z",
    resolved_at: null,
    logo_url: null,
    closed_at: null,
    closed_reason: null,
    checked_at: null,
    ...partial,
  };
}

const leads = [
  lead({ id: "a", score: 95, title: "Estágio em Análise de Dados", company: "Nuvem Pay", work_model: "remoto", deadline: "2026-12-20" }),
  lead({ id: "b", score: 82, title: "Estágio em Desenvolvimento", company: "Banco Aurora", location: "Belo Horizonte, MG", deadline: "2026-12-01" }),
  lead({ id: "c", score: 70, title: "Trainee de Tecnologia", company: "Ipê", work_model: "presencial", published_at: "2026-11-24T10:00:00Z" }),
];
const ids = (list: JobLead[]) => list.map((item) => item.id);
const withFilters = (patch: Partial<typeof DEFAULT_LEAD_FILTERS>) => ids(filterLeads(leads, { ...DEFAULT_LEAD_FILTERS, ...patch }));

describe("filtros das vagas sugeridas", () => {
  it("sem filtro, mostra tudo pela maior nota", () => {
    expect(withFilters({})).toEqual(["a", "b", "c"]);
  });

  it("busca em cargo, empresa e cidade, sem ligar para acento e maiúscula", () => {
    expect(withFilters({ text: "analise" })).toEqual(["a"]);
    expect(withFilters({ text: "AURORA" })).toEqual(["b"]);
    expect(withFilters({ text: "belo horizonte estágio" })).toEqual(["b"]);
    expect(withFilters({ text: "marketing" })).toEqual([]);
  });

  it("filtra por nota mínima e modelo de trabalho", () => {
    expect(withFilters({ minScore: 80 })).toEqual(["a", "b"]);
    expect(withFilters({ workModel: "presencial" })).toEqual(["c"]);
  });

  it("ordena pelo prazo (sem prazo no fim) ou pelas mais recentes", () => {
    expect(withFilters({ sort: "prazo" })).toEqual(["b", "a", "c"]);
    expect(withFilters({ sort: "recentes" })[0]).toBe("c");
  });

  it("não mexe na lista original", () => {
    withFilters({ sort: "prazo" });
    expect(ids(leads)).toEqual(["a", "b", "c"]);
  });
});
