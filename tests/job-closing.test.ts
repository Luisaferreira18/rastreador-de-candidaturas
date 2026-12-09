import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  checkAtSource,
  checkLeadsForUser,
  deadlinePassed,
  greenhouseApiUrl,
  gupyVerdict,
  leverApiUrl,
  type LeadToCheck,
} from "@/features/job-search/closing";
import type { FetchPage } from "@/features/job-search/sources/http";
import { createFakeSupabase } from "./support/fake-supabase";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/vagas/${name}`, import.meta.url), "utf8");

/** Vaga real que saiu do ar: o Lever responde 404 na página e na API. */
const CIANDT_REMOVIDA = "https://jobs.lever.co/ciandt/31217670-fafc-46e3-8fdd-f6e25a337b15";
/** Vaga real encerrada na Gupy (Vertem, prazo 05/12/2026): redireciona para a página de carreiras. */
const VERTEM_ENCERRADA = "https://estagiovertem.gupy.io/job/eyJqb2JJZCI6MTI2ODcxNTl9=?jobBoardSource=gupy_portal";
/** Vaga real aberta na Gupy (Genial, 07/12/2026). */
const GENIAL_ABERTA = "https://genial.gupy.io/job/eyJqb2JJZCI6MTI5NDUyMzcsInNvdXJjZSI6Imd1cHlfcG9ydGFsIn0=?jobBoardSource=gupy_portal";

function lead(partial: Partial<LeadToCheck> & Pick<LeadToCheck, "id" | "source" | "url" | "external_id">): LeadToCheck {
  return { company: "Empresa", deadline: null, ...partial };
}

/** Responde como as fontes reais responderam. */
const realSources: FetchPage = async (url) => {
  if (url === "https://api.lever.co/v0/postings/ciandt/31217670-fafc-46e3-8fdd-f6e25a337b15") {
    return { status: 404, url, text: fixture("lever-vaga-removida.json") };
  }
  if (url === VERTEM_ENCERRADA) return { status: 200, url: "https://estagiovertem.gupy.io/", text: "<title>Estágio Vertem</title>" };
  if (url === GENIAL_ABERTA) return { status: 200, url, text: fixture("gupy-vaga-aberta.html") };
  if (url.startsWith("https://boards-api.greenhouse.io/v1/boards/stone/jobs/")) return { status: 404, url, text: "" };
  return { status: 200, url, text: "{}" };
};

describe("quando uma vaga sugerida fechou", () => {
  it("prazo vencido fecha; prazo hoje ainda vale", () => {
    expect(deadlinePassed("2026-12-05", "2026-12-07")).toBe(true);
    expect(deadlinePassed("2026-12-07", "2026-12-07")).toBe(false);
    expect(deadlinePassed(null, "2026-12-07")).toBe(false);
  });

  it("Lever: vaga da CI&T fora do ar (404) fica encerrada", async () => {
    expect(leverApiUrl(CIANDT_REMOVIDA)).toBe("https://api.lever.co/v0/postings/ciandt/31217670-fafc-46e3-8fdd-f6e25a337b15");
    const verdict = await checkAtSource(
      lead({ id: "1", source: "lever", url: CIANDT_REMOVIDA, external_id: "31217670-fafc-46e3-8fdd-f6e25a337b15" }),
      realSources,
    );
    expect(verdict).toBe("encerrada");
  });

  it("Gupy: a vaga encerrada redireciona para a página inicial de carreiras", async () => {
    const verdict = await checkAtSource(lead({ id: "2", source: "gupy", url: VERTEM_ENCERRADA, external_id: "12687159" }), realSources);
    expect(verdict).toBe("encerrada");
  });

  it("Gupy: a vaga aberta continua aberta (o status da página de carreiras não confunde)", async () => {
    const verdict = await checkAtSource(lead({ id: "3", source: "gupy", url: GENIAL_ABERTA, external_id: "12945237" }), realSources);
    expect(verdict).toBe("aberta");
  });

  it("Gupy: status de fechada, página com erro ou formato novo", () => {
    const page = (text: string, status = 200) => ({ status, url: "https://x.gupy.io/job/abc", text });
    expect(gupyVerdict(page('"status":"closed","code":"1-77"'), "77")).toBe("encerrada");
    expect(gupyVerdict(page("", 404), "77")).toBe("encerrada");
    expect(gupyVerdict(page("", 503), "77")).toBe("desconhecido");
    expect(gupyVerdict(page('"status":"published","code":"1-78"'), "77")).toBe("desconhecido");
  });

  it("Greenhouse: acha a página pelo link ou pela lista pronta de empresas", () => {
    expect(greenhouseApiUrl({ url: "https://job-boards.greenhouse.io/vtex/jobs/123", external_id: "123", company: "VTEX" })).toBe(
      "https://boards-api.greenhouse.io/v1/boards/vtex/jobs/123",
    );
    expect(greenhouseApiUrl({ url: "https://www.stone.com.br/vagas?gh_jid=456", external_id: "456", company: "Stone" })).toBe(
      "https://boards-api.greenhouse.io/v1/boards/stone/jobs/456",
    );
    expect(greenhouseApiUrl({ url: "https://empresa.com/vagas?gh_jid=9", external_id: "9", company: "Desconhecida" })).toBeNull();
  });

  it("na dúvida, não fecha: erro de rede, outra resposta, LinkedIn ou link estranho", async () => {
    const offline: FetchPage = async () => {
      throw new Error("sem rede");
    };
    expect(await checkAtSource(lead({ id: "4", source: "lever", url: CIANDT_REMOVIDA, external_id: "x" }), offline)).toBe("desconhecido");
    const linkedin = lead({ id: "5", source: "linkedin", url: "https://www.linkedin.com/jobs/view/4012345678/", external_id: "4012345678" });
    expect(await checkAtSource(linkedin, realSources)).toBe("desconhecido");
    const fake = lead({ id: "6", source: "gupy", url: "https://golpe.exemplo/job/1", external_id: "1" });
    expect(await checkAtSource(fake, realSources)).toBe("desconhecido");
  });
});

describe("conferência das vagas de uma pessoa", () => {
  const NOW = new Date("2026-12-07T12:00:00Z");

  it("fecha por prazo sem baixar nada, confere as outras e marca a hora da conferência", async () => {
    const toCheck = [
      lead({ id: "lever", source: "lever", url: CIANDT_REMOVIDA, external_id: "31217670-fafc-46e3-8fdd-f6e25a337b15" }),
      lead({ id: "aberta", source: "gupy", url: GENIAL_ABERTA, external_id: "12945237" }),
    ];
    const { client, calls } = createFakeSupabase({
      "job_leads.update": [{ data: [{ id: "vencida" }], error: null }, { data: null, error: null }, { data: null, error: null }],
      "job_leads.select": { data: toCheck, error: null },
    });
    const fetched: string[] = [];
    const result = await checkLeadsForUser(client as never, "u1", {
      limit: 15,
      now: NOW,
      fetchPage: (url) => {
        fetched.push(url);
        return realSources(url);
      },
    });
    expect(result).toEqual({ checked: 3, closed: 2 });

    const [byDeadline, , closeCall, touchCall] = calls;
    expect(byDeadline).toMatchObject({ operation: "update", payload: { closed_reason: "prazo" } });
    expect(byDeadline.filters).toContainEqual(["deadline<", "2026-12-07"]);
    expect(byDeadline.filters).toContainEqual(["user_id", "u1"]);
    expect(closeCall).toMatchObject({ operation: "update", payload: { closed_reason: "fonte" } });
    expect(closeCall.filters).toContainEqual(["id", ["lever"]]);
    expect(touchCall).toMatchObject({ operation: "update", payload: { checked_at: NOW.toISOString() } });
    expect(touchCall.filters).toContainEqual(["id", ["aberta"]]);
    // Só baixou as duas vagas: a de prazo vencido não precisou.
    expect(fetched).toHaveLength(2);
  });

  it("não confere de novo a mesma vaga recebida por outra pessoa no mesmo cron", async () => {
    const shared = [lead({ id: "a", source: "lever", url: CIANDT_REMOVIDA, external_id: "31217670-fafc-46e3-8fdd-f6e25a337b15" })];
    const cache = new Map();
    let downloads = 0;
    const counting: FetchPage = (url) => {
      downloads++;
      return realSources(url);
    };
    for (const user of ["u1", "u2"]) {
      const { client } = createFakeSupabase({ "job_leads.select": { data: shared, error: null } });
      await checkLeadsForUser(client as never, user, { limit: 60, now: NOW, cache, fetchPage: counting });
    }
    expect(downloads).toBe(1);
  });
});
