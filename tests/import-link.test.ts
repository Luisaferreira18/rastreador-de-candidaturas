import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { mergeNotes, missingFields } from "@/features/applications/schema";
import { leverApiUrl } from "@/features/job-search/closing";
import { importJob, parseJobLink } from "@/features/job-search/import-link";
import { findRequirements, findWorkModel, htmlToLines, joinRequirements, MAX_REQUIREMENTS } from "@/features/job-search/requirements";
import { gupyCompanyName } from "@/features/job-search/sources/gupy";
import { SourceError, type FetchPage } from "@/features/job-search/sources/http";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/vagas/${name}`, import.meta.url), "utf8");
const answering = (text: string, page: { status?: number; url?: string } = {}) =>
  vi.fn<FetchPage>(async (url) => ({ status: page.status ?? 200, url: page.url ?? url, text }));

const LEVER_ID = "9601b397-67e5-4c88-a8c0-b07dc8bb5c4d";

describe("reconhecer o link", () => {
  it("Gupy: número, código em base64 e link sem https", () => {
    const expected = { source: "gupy", host: "franq.gupy.io", id: "12999379", url: "https://franq.gupy.io/jobs/12999379" };
    const hash = Buffer.from('{"jobId":12999379,"source":"gupy_portal"}').toString("base64");
    expect(parseJobLink("https://franq.gupy.io/jobs/12999379?jobBoardSource=share_link")).toEqual(expected);
    expect(parseJobLink(`https://franq.gupy.io/job/${hash}?jobBoardSource=gupy_portal`)).toEqual(expected);
    expect(parseJobLink(" franq.gupy.io/jobs/12999379 ")).toEqual(expected);
  });

  it("Lever e Greenhouse, inclusive a vaga dentro do site da empresa", () => {
    expect(parseJobLink(`https://jobs.lever.co/swile/${LEVER_ID}/apply`)).toMatchObject({ source: "lever", slug: "swile", id: LEVER_ID, eu: false });
    expect(parseJobLink(`https://jobs.eu.lever.co/swile/${LEVER_ID}`)).toMatchObject({ eu: true });
    expect(parseJobLink("https://job-boards.greenhouse.io/stone/jobs/8222789003")).toMatchObject({ source: "greenhouse", slug: "stone", id: "8222789003" });
    expect(parseJobLink("https://boards.greenhouse.io/embed/job_app?for=stone&token=8222789003")).toMatchObject({ slug: "stone", id: "8222789003" });
    expect(parseJobLink("https://carreiras.btgpactual.com/vagas?gh_jid=6123606004")).toMatchObject({ slug: "btgpactual", id: "6123606004" });
  });

  it("recusa outros sites, endereços parecidos e páginas que não são de uma vaga", () => {
    for (const link of [
      "",
      "não é link",
      "https://exemplo.com/jobs/123456",
      "https://franq.gupy.io.exemplo.com/jobs/123",
      "https://franq.gupy.io:8080/jobs/123",
      "https://usuario:senha@franq.gupy.io/jobs/123",
      "https://franq.gupy.io/",
      "https://portal.gupy.io/job-search/term=dados",
      "https://franq.gupy.io/job/abc",
      "https://jobs.lever.co/swile",
      "https://jobs.lever.co/swile/../../x",
      "https://job-boards.greenhouse.io/stone",
      "https://exemplo.com/vagas?gh_jid=123",
      "https://linkedin.com.exemplo.net/jobs/view/4012345678",
      "https://www.linkedin.com/in/alguem",
      "http://169.254.169.254/jobs/1",
    ]) {
      expect(parseJobLink(link), link).toBeNull();
    }
  });
});

describe("LinkedIn: só o que está no link", () => {
  it("cargo e empresa pelo texto do link, sem acessar o site", async () => {
    const fetchPage = answering("");
    const job = await importJob("https://br.linkedin.com/jobs/view/est%C3%A1gio-em-dados-at-banco-aurora-4012345678?trk=abc", fetchPage);
    expect(job).toEqual({
      source: "linkedin",
      values: { company: "Banco Aurora", roleTitle: "Estágio em dados", jobUrl: "https://www.linkedin.com/jobs/view/4012345678/", platform: "linkedin" },
    });
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it("link só com o número guarda o endereço", async () => {
    const fetchPage = answering("");
    for (const link of ["https://www.linkedin.com/jobs/view/4012345678/", "https://www.linkedin.com/jobs/search/?currentJobId=4012345678&keywords=dados"]) {
      expect((await importJob(link, fetchPage)).values).toEqual({ jobUrl: "https://www.linkedin.com/jobs/view/4012345678/", platform: "linkedin" });
    }
    expect(fetchPage).not.toHaveBeenCalled();
  });
});

describe("importar vagas reais", () => {
  it("Gupy: todos os campos, e o título corrige o estágio cadastrado como efetivo", async () => {
    const fetchPage = answering(fixture("gupy-pagina-estagio-eldorado.html"));
    const { values } = await importJob("https://institutoeldorado.gupy.io/jobs/12859750?jobBoardSource=x", fetchPage);
    expect(fetchPage).toHaveBeenCalledWith("https://institutoeldorado.gupy.io/jobs/12859750");
    expect(values).toMatchObject({
      company: "Instituto de Pesquisas Eldorado",
      roleTitle: "Estágio em Análise de Dados e IA",
      jobType: "estagio",
      workModel: "presencial",
      location: "Campinas, SP",
      platform: "gupy",
    });
    expect(values.notes).toContain("Inscrições até 08/01/2027.");
    expect(values.notes).toContain("Requisitos:\n- Graduação em andamento em Ciência da Computação");
    expect(missingFields(values)).toEqual([]);
  });

  it("Greenhouse: requisitos e modelo achados no texto; o tipo fica para conferir", async () => {
    const fetchPage = answering(fixture("greenhouse-vaga-banco-pan.json"));
    const { values } = await importJob("https://job-boards.greenhouse.io/bancopan/jobs/6188631004", fetchPage);
    expect(fetchPage).toHaveBeenCalledWith("https://boards-api.greenhouse.io/v1/boards/bancopan/jobs/6188631004");
    expect(values).toMatchObject({ company: "Banco PAN", workModel: "hibrido", location: "São Paulo", platform: "site_empresa" });
    expect(values.notes).toContain("Requisitos:\n- Experiência com produtos consignados");
    expect(missingFields(values)).toEqual(["tipo de vaga"]);
  });

  it("Lever: CLT escrito no texto", async () => {
    const { values } = await importJob(`https://jobs.lever.co/swile/${LEVER_ID}`, answering(fixture("lever-vaga-swile.json")));
    expect(values).toMatchObject({
      company: "Swile",
      roleTitle: "Analista Pleno de Riscos e Controles Internos",
      jobType: "clt",
      workModel: "hibrido",
      location: "São Paulo, Brazil",
    });
    expect(values.notes).toContain("Requisitos:\n- Formação superior em Administração");
  });

  it("PJ no título é o cliente, não o contrato", async () => {
    const job = { id: 1, title: "Analista BTG Empresas PJ", absolute_url: "https://carreiras.btgpactual.com/vagas?gh_jid=1", content: "" };
    const { values } = await importJob("https://job-boards.greenhouse.io/btgpactual/jobs/1", answering(JSON.stringify(job)));
    expect(values.jobType).toBeUndefined();
  });

  it("explica quando a vaga fechou, o site falhou ou mudou de formato", async () => {
    const gupy = "https://vertem.gupy.io/jobs/1234567";
    await expect(importJob(gupy, answering("<html></html>", { url: "https://vertem.gupy.io/candidates/signin" }))).rejects.toThrow("não está mais no ar");
    await expect(importJob(`https://jobs.lever.co/swile/${LEVER_ID}`, answering(fixture("lever-vaga-removida.json"), { status: 404 }))).rejects.toThrow("não está mais no ar");
    await expect(importJob(gupy, answering("<html></html>"))).rejects.toThrow("formato que o app não conhece");
    await expect(importJob(gupy, answering("", { status: 503 }))).rejects.toThrow("erro 503");
    await expect(importJob(gupy, async () => Promise.reject(new SourceError("não respondeu a tempo")))).rejects.toThrow("não respondeu a tempo");
    await expect(importJob("https://exemplo.com/vaga", answering(""))).rejects.toThrow("preencha à mão");
  });
});

describe("requisitos no texto da vaga", () => {
  it("para no próximo título e não confunde diferenciais com requisitos", () => {
    const lines = htmlToLines(
      "<h3>Responsabilidades</h3><ul><li>Criar painéis</li></ul><h3>O que buscamos</h3><p>Obrigatórios:</p><ul><li><p>SQL&nbsp;&amp; Python</p></li></ul><p>Desejáveis:</p><ul><li>Spark</li></ul>",
    );
    expect(findRequirements(lines)).toBe("Obrigatórios:\n- SQL & Python");
    expect(findRequirements(htmlToLines("<p>Diferenciais e requisitos desejáveis</p><ul><li>Spark</li></ul>"))).toBeNull();
  });

  it("corta textos longos no fim de uma linha", () => {
    const text = joinRequirements(Array.from({ length: 100 }, () => `- ${"x".repeat(98)}`))!;
    expect(text.length).toBeLessThanOrEqual(MAX_REQUIREMENTS + 2);
    expect(text.endsWith("x\n…")).toBe(true);
  });

  it("modelo de trabalho: etiqueta do LinkedIn e seção, mas não os benefícios", () => {
    expect(findWorkModel(["#LI-HYBRID"])).toBe("hibrido");
    expect(findWorkModel(["#LI-ONSITE (presencial)"])).toBe("presencial");
    expect(findWorkModel(["Modelo de trabalho", "Presencial • Campinas/SP"])).toBe("presencial");
    expect(findWorkModel(["Benefícios", "- Auxílio home office"])).toBeNull();
    expect(findWorkModel(["#LI-REMOTE", "#LI-HYBRID"])).toBeNull();
  });
});

describe("detalhes", () => {
  it("as observações que já existiam ficam", () => {
    expect(mergeNotes("", "Requisitos:\n- SQL")).toBe("Requisitos:\n- SQL");
    expect(mergeNotes("Indicação da Bia", "Requisitos:\n- SQL")).toBe("Indicação da Bia\n\nRequisitos:\n- SQL");
    // Importar de novo não repete.
    expect(mergeNotes("Indicação da Bia\n\nRequisitos:\n- SQL", "Requisitos:\n- SQL")).toBe("Indicação da Bia\n\nRequisitos:\n- SQL");
  });

  it("o ano sai do nome da empresa mesmo depois de \"Estágio\"", () => {
    expect(gupyCompanyName("Estágio 2027 - Grupo Solví", "https://solvi.gupy.io/jobs/1")).toBe("Grupo Solví");
  });

  it("vaga do Lever na Europa é conferida na API da Europa", () => {
    expect(leverApiUrl(`https://jobs.eu.lever.co/swile/${LEVER_ID}`)).toBe(`https://api.eu.lever.co/v0/postings/swile/${LEVER_ID}`);
  });
});
