import { describe, expect, it, vi } from "vitest";
import { parseMessage } from "@/features/inbox/parser";
import { reevaluate, type StoredItem } from "@/features/inbox/reevaluate";
import { runSearchForUser } from "@/features/job-search/run";
import type { Tables } from "@/types/database";
import { createFakeSupabase } from "./support/fake-supabase";

describe("vagas sugeridas que já estavam guardadas", () => {
  const row = {
    roles: ["Desenvolvimento", "Dados"],
    keywords: [],
    excluded_words: [],
    city: "Belo Horizonte",
    state: "MG",
    work_models: ["hibrido", "remoto"],
    job_types: ["estagio", "clt"],
    min_salary_cents: null,
    use_gupy: true,
    use_company_boards: false,
    extra_boards: [],
  } as unknown as Tables<"job_profiles">;
  const gupy = (id: number, name: string, extra: object = {}) => ({
    id,
    name,
    description: "Trabalhe com a gente.",
    careerPageName: "Empresa",
    type: "vacancy_type_effective",
    publishedDate: "2026-12-01T12:00:00.000Z",
    workplaceType: "remote",
    jobUrl: `https://empresa.gupy.io/job/${id}`,
    ...extra,
  });
  const lead = (id: string, external_id: string, status = "nova") => ({ id, source: "gupy", external_id, status });

  async function search(leads: object[], jobs: object[]) {
    const fake = createFakeSupabase({
      "job_leads.select": { data: leads, error: null },
      "applications.select": { data: [], error: null },
      "resumes.select": { data: null, error: null },
    });
    await runSearchForUser(fake.client as never, "u1", row, { fetchJson: vi.fn(async () => ({ data: jobs })), today: "2026-12-09" });
    return fake.calls.filter((call) => call.table === "job_leads" && call.operation === "delete");
  }

  it("sai a que o filtro atual recusa, mesmo sem currículo", async () => {
    const deletes = await search(
      [lead("senior", "1"), lead("boa", "2"), lead("descartada", "3", "descartada"), lead("adicionada", "4", "adicionada"), lead("sumiu", "5")],
      [
        gupy(1, "Master Data Developer - Dados"),
        gupy(2, "Analista de Dados Júnior"),
        gupy(3, "Desenvolvimento Sênior"),
        gupy(4, "Dados Sênior"),
      ],
    );
    expect(deletes).toHaveLength(1);
    expect(deletes[0].filters).toEqual(expect.arrayContaining([["id", ["senior"]], ["status", "nova"]]));
  });

  it("se todas ainda combinam, nada é apagado", async () => {
    expect(await search([lead("boa", "2")], [gupy(2, "Analista de Dados Júnior")])).toEqual([]);
  });
});

describe("cargo lido do e-mail", () => {
  it("LinkedIn em uma linha só: 'inc' é da empresa, não do cargo", () => {
    const parsed = parseMessage({
      from: "LinkedIn <jobs-noreply@linkedin.com>",
      subject: "Ana, sua candidatura foi enviada à Hubble inc",
      body: "Sua candidatura foi enviada à Hubble inc Estagiário em Engenharia de Inteligência Artificial Hubble inc Belo Horizonte, MG",
      receivedOn: "2026-12-03",
    });
    expect(parsed).toMatchObject({ company: "Hubble", roleTitle: "Estagiário em Engenharia de Inteligência Artificial" });
  });

  const stored = (role_title: string | null): StoredItem => ({
    source: "email",
    sender: "falconicarreiras@ses-mail.inhire.app",
    subject: "Recebemos sua inscrição – Processo Seletivo Falconi",
    snippet: "Olá, Ana! Ficamos muito felizes em receber sua inscrição para fazer parte da Falconi.",
    received_at: "2026-12-04T00:25:00Z",
    kind: "confirmacao",
    suggested_stage: "enviada",
    company: "Falconi",
    role_title,
    task_title: null,
  });

  it("a releitura tira o cargo guardado que não é cargo", () => {
    expect(reevaluate(stored("Fazer parte da Falconi"))).toEqual({ action: "atualizar", patch: { role_title: null } });
  });

  it("e mantém o cargo que já estava certo", () => {
    expect(reevaluate(stored("Estágio em Consultoria"))).toBeNull();
    expect(reevaluate(stored(null))).toBeNull();
  });
});
