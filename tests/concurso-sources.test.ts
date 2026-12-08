import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchDouNotices } from "@/features/concursos/search/dou";
import { SourceError, requestWithRetry, type Fetcher } from "@/features/concursos/search/http";
import { QD_API } from "@/features/concursos/search/querido-diario";
import { refreshCatalog } from "@/features/concursos/search/run";
import { createFakeSupabase } from "./support/fake-supabase";

/**
 * O que as fontes responderam de verdade em 07/12/2026:
 * - a página de Dados Abertos da Imprensa Nacional responde 404 para qualquer mês
 *   (o portal mudou para gov.br/imprensanacional, e o link novo aponta para o antigo);
 * - a API do Querido Diário mudou para api.queridodiario.org.br e oscila: às vezes
 *   520 do Cloudflare depois de 30 s, às vezes 200 em menos de 1 s.
 */
const TODAY = "2026-12-07";

const noWait = async () => {};
const response = (status: number, body = "{}") => new Response(body, { status });
const timeout = () => {
  throw new DOMException("tempo esgotado", "TimeoutError");
};

describe("novas tentativas", () => {
  it("o 520 do Cloudflare passa na segunda tentativa", async () => {
    const waits: number[] = [];
    const fetchImpl = vi.fn().mockResolvedValueOnce(response(520)).mockResolvedValueOnce(response(200, '{"cities":[]}'));
    const result = await requestWithRetry("https://api.queridodiario.org.br/cities", {}, {
      fetchImpl,
      wait: async (ms) => {
        waits.push(ms);
      },
    });
    expect(result.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(waits).toEqual([1000]);
  });

  it("sem resposta três vezes: desiste dizendo quantas tentativas fez", async () => {
    const fetchImpl = vi.fn().mockImplementation(timeout);
    await expect(requestWithRetry("https://x", {}, { fetchImpl, wait: noWait })).rejects.toThrow("não respondeu a tempo (3 tentativas)");
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("404 não muda com nova tentativa", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(404));
    await expect(requestWithRetry("https://x", {}, { fetchImpl, wait: noWait })).rejects.toThrow("arquivo não encontrado");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("erro que não passa (400) também para na hora", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(400));
    await expect(requestWithRetry("https://x", {}, { fetchImpl, wait: noWait })).rejects.toThrow("respondeu com erro 400");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

function fetcherWith(overrides: Partial<Fetcher>): Fetcher {
  const fail = async () => {
    throw new Error("não usado");
  };
  return { json: fail, text: fail, bytes: fail, login: fail, ...overrides };
}

describe("Diário Oficial da União", () => {
  it("sem INLABS, a página de Dados Abertos fora do ar vira um erro claro", async () => {
    const fetcher = fetcherWith({
      text: async () => {
        throw new SourceError("arquivo não encontrado");
      },
    });
    await expect(fetchDouNotices(fetcher, ["2026-12-07"], TODAY, null)).rejects.toThrow(
      "a página de Dados Abertos da Imprensa Nacional está fora do ar (404)",
    );
  });

  it("com INLABS, fim de semana sem edição não é erro", async () => {
    const fetcher = fetcherWith({
      login: async () => ["inlabs_session_cookie=abc; path=/"],
      bytes: async () => {
        throw new SourceError("arquivo não encontrado");
      },
    });
    const result = await fetchDouNotices(fetcher, ["2026-12-05", "2026-12-06"], TODAY, { email: "a@x", password: "s" });
    expect(result).toEqual({ notices: [], via: "inlabs", warning: null, noEdition: true });
  });
});

describe("status de cada fonte na busca", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("os dois casos reais: DOU sem a página de Dados Abertos e Querido Diário sem responder", async () => {
    vi.stubEnv("INLABS_EMAIL", "");
    vi.stubEnv("INLABS_PASSWORD", "");
    const { client } = createFakeSupabase({ "concurso_source_runs.select": { data: [], error: null } });
    const fetcher = fetcherWith({
      text: async () => {
        throw new SourceError("arquivo não encontrado");
      },
      json: async () => {
        throw new SourceError("não respondeu a tempo (3 tentativas)");
      },
    });

    const result = await refreshCatalog(client as never, { places: ["Belo Horizonte/MG"], fetcher, today: TODAY });

    expect(result.sources).toEqual([
      {
        source: "dou",
        status: "fora-do-ar",
        detail: "a página de Dados Abertos da Imprensa Nacional está fora do ar (404)",
        hint: "Com o cadastro grátis no INLABS (INLABS_EMAIL e INLABS_PASSWORD na Vercel), o DOU é lido sem depender dessa página.",
      },
      {
        source: "querido_diario",
        status: "fora-do-ar",
        detail: "não respondeu a tempo (3 tentativas)",
        hint: "A API do Querido Diário oscila: a próxima busca tenta de novo.",
      },
    ]);
    // A lista antiga de erros continua (buscas salvas antes desta versão a usam).
    expect(result.errors).toHaveLength(2);
  });

  it("perfil sem cidades: o Querido Diário nem é consultado", async () => {
    const { client } = createFakeSupabase({
      "concurso_source_runs.select": { data: [{ source: "dou", last_run_at: new Date().toISOString(), last_date: TODAY }], error: null },
    });
    const result = await refreshCatalog(client as never, { places: [], fetcher: fetcherWith({}), today: TODAY });
    expect(result.sources).toEqual([
      { source: "dou", status: "ok", detail: "lido nas últimas 6 horas", hint: null },
      { source: "querido_diario", status: "nao-lida", detail: "nenhuma cidade no perfil", hint: null },
    ]);
  });

  it("o Querido Diário é consultado no endereço novo", () => {
    expect(QD_API).toBe("https://api.queridodiario.org.br");
  });
});
