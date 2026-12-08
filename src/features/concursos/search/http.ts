/**
 * Downloads das fontes de concursos, com tempo limite, tamanho máximo, um
 * identificador honesto e novas tentativas quando a fonte oscila. Recebidos
 * de fora nas funções da busca, para os testes rodarem sem internet.
 */

import { SourceError } from "@/features/job-search/sources/http";

export { SourceError };

export const USER_AGENT = "RastreadorDeCandidaturas/1.0 (busca diaria de concursos)";

export type Fetcher = {
  json: (url: string) => Promise<unknown>;
  text: (url: string, init?: { headers?: Record<string, string> }) => Promise<string>;
  /** Arquivo binário (os ZIP do Diário Oficial). */
  bytes: (url: string, init?: { headers?: Record<string, string>; maxBytes?: number }) => Promise<Uint8Array>;
  /** Formulário de login (INLABS): devolve os cookies da resposta. */
  login: (url: string, form: Record<string, string>, headers?: Record<string, string>) => Promise<string[]>;
};

/** Por tentativa: o Querido Diário às vezes fica 30 segundos sem responder e depois responde em 1. */
const TIMEOUT_MS = 15_000;
/** O arquivo do mês da Seção 3 passa de 60 MB. */
const DEFAULT_MAX_BYTES = 120 * 1024 * 1024;
/**
 * Respostas que costumam passar: muitas tentativas (429), servidor sobrecarregado
 * e os erros do Cloudflare entre ele e o servidor de origem (520 a 524).
 */
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504, 520, 521, 522, 523, 524]);

type RetryOptions = {
  timeout?: number;
  attempts?: number;
  /** Para os testes: sem esperar de verdade e sem rede. */
  wait?: (ms: number) => Promise<void>;
  fetchImpl?: typeof fetch;
};

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Pede a página e tenta de novo (1 s, depois 3 s) quando a fonte não responde
 * a tempo ou devolve um erro passageiro. "Não encontrado" (404) não muda com
 * nova tentativa: para na hora.
 */
export async function requestWithRetry(url: string, init: RequestInit = {}, options: RetryOptions = {}): Promise<Response> {
  const attempts = options.attempts ?? 3;
  const wait = options.wait ?? sleep;
  const fetchImpl = options.fetchImpl ?? fetch;
  let problem = "não foi possível conectar";

  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) await wait(attempt === 1 ? 1000 : 3000);
    let response: Response;
    try {
      response = await fetchImpl(url, {
        ...init,
        headers: { "User-Agent": USER_AGENT, ...(init.headers as Record<string, string> | undefined) },
        signal: AbortSignal.timeout(options.timeout ?? TIMEOUT_MS),
        cache: "no-store",
      });
    } catch (error) {
      const timedOut = error instanceof DOMException && error.name === "TimeoutError";
      problem = timedOut ? "não respondeu a tempo" : "não foi possível conectar";
      continue;
    }
    if (response.status === 404) throw new SourceError("arquivo não encontrado");
    if (RETRYABLE_STATUS.has(response.status)) {
      problem = `respondeu com erro ${response.status}`;
      continue;
    }
    if (!response.ok && response.status !== 302) throw new SourceError(`respondeu com erro ${response.status}`);
    return response;
  }
  throw new SourceError(attempts > 1 ? `${problem} (${attempts} tentativas)` : problem);
}

export const defaultFetcher: Fetcher = {
  async json(url) {
    const response = await requestWithRetry(url, { headers: { Accept: "application/json" } });
    try {
      return await response.json();
    } catch {
      throw new SourceError("respondeu num formato inesperado");
    }
  },
  async text(url, init) {
    return (await requestWithRetry(url, { headers: init?.headers })).text();
  },
  async bytes(url, init) {
    // Arquivo grande: duas tentativas, com mais tempo cada.
    const response = await requestWithRetry(url, { headers: init?.headers }, { timeout: 120_000, attempts: 2 });
    const max = init?.maxBytes ?? DEFAULT_MAX_BYTES;
    if (Number(response.headers.get("content-length") ?? 0) > max) throw new SourceError("arquivo grande demais");
    const buffer = new Uint8Array(await response.arrayBuffer());
    if (buffer.length > max) throw new SourceError("arquivo grande demais");
    return buffer;
  },
  async login(url, form, headers) {
    // Login não se repete sozinho: uma tentativa só.
    const response = await requestWithRetry(
      url,
      {
        method: "POST",
        redirect: "manual",
        headers: { "Content-Type": "application/x-www-form-urlencoded", ...headers },
        body: new URLSearchParams(form).toString(),
      },
      { attempts: 1 },
    );
    return response.headers.getSetCookie();
  },
};
