import { runInNewContext } from "node:vm";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GMAIL_QUERY, MAX_SENT_IDS, SCRIPT_VERSION, buildAppsScript } from "@/features/inbox/apps-script";
import { scriptHealth, type ScriptSettings } from "@/features/inbox/script-health";

const rpc = vi.fn();
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://exemplo.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_teste";
const { POST } = await import("@/app/api/inbox/heartbeat/route");

const SITE = "https://exemplo.app";
const TOKEN = "rdc_token-pessoal-com-tamanho-suficiente";

type Call = { url: string; payload?: string };

/** Um Apps Script de mentira: Gmail com `threads` conversas e o app respondendo `status`. */
function runScript(options: { threads: number; status?: number; savedIds?: string[] }) {
  const calls: Call[] = [];
  const searches: { query: string; start: number; max: number }[] = [];
  const properties = new Map<string, string>(options.savedIds ? [["enviados", JSON.stringify(options.savedIds)]] : []);
  const now = Date.now();
  const thread = (index: number) => ({
    getMessages: () => [
      {
        getId: () => `msg${String(index).padStart(13, "0")}`,
        getFrom: () => "Nuvem Pay <noreply@gupy.io>",
        getSubject: () => "Recebemos sua candidatura",
        getDate: () => new Date(now - 60_000),
        getPlainBody: () => "Recebemos sua candidatura.",
      },
    ],
  });
  const context = {
    console: { log: () => {} },
    JSON,
    Date,
    String,
    Error,
    GmailApp: {
      search: (query: string, start: number, max: number) => {
        searches.push({ query, start, max });
        const count = Math.max(0, Math.min(max, options.threads - start));
        return Array.from({ length: count }, (_, i) => thread(start + i));
      },
    },
    UrlFetchApp: {
      fetch: (url: string, init: { payload?: string } = {}) => {
        calls.push({ url, payload: init.payload });
        const isBusca = url.includes("/api/inbox/busca");
        const code = url.includes("/api/inbox/email") ? (options.status ?? 200) : 200;
        return {
          getResponseCode: () => code,
          getContentText: () => (isBusca ? JSON.stringify({ busca: "from:gupy.io" }) : code === 200 ? "{}" : "Erro no servidor"),
        };
      },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key: string) => properties.get(key) ?? null,
        setProperty: (key: string, value: string) => {
          // O Apps Script recusa valores acima de 9 KB por propriedade.
          if (value.length > 9 * 1024) throw new Error("Argument too large: value");
          properties.set(key, value);
        },
      }),
    },
  };
  const script = buildAppsScript({ site: SITE, token: TOKEN });
  let error: unknown = null;
  try {
    runInNewContext(`${script}\nverificarEmails();`, context);
  } catch (caught) {
    error = caught;
  }
  return { calls, searches, properties, error };
}

describe("busca do Gmail", () => {
  it.each(["oraclecloud.com", "taleo.net", "successfactors", "eightfold.ai", "fcinterview", "gupy.com.br", "icims.com"])(
    "inclui %s",
    (sender) => {
      expect(GMAIL_QUERY).toContain(sender);
    },
  );
});

describe("script do Google (rodando num Apps Script de mentira)", () => {
  it("lê além de 50 conversas, de 50 em 50, até acabar", () => {
    const { searches, calls, error } = runScript({ threads: 120 });
    expect(error).toBeNull();
    expect(searches.map((search) => search.start)).toEqual([0, 50, 100]);
    const sent = calls.filter((call) => call.url.endsWith("/api/inbox/email"));
    // 120 mensagens, em lotes de até 50.
    expect(sent.map((call) => JSON.parse(call.payload!).emails.length)).toEqual([50, 50, 20]);
  });

  it("pergunta a busca ao app e avisa no fim que deu certo, com a versão", () => {
    const { calls } = runScript({ threads: 2 });
    expect(calls[0].url).toBe(`${SITE}/api/inbox/busca?v=${SCRIPT_VERSION}`);
    const last = calls[calls.length - 1];
    expect(last.url).toBe(`${SITE}/api/inbox/heartbeat`);
    expect(JSON.parse(last.payload!)).toEqual({ erro: null, versao: SCRIPT_VERSION });
  });

  it("quando o app falha, avisa o erro e guarda o que já foi enviado", () => {
    const { calls, error } = runScript({ threads: 3, status: 500 });
    expect(String(error)).toContain("Erro ao enviar (500)");
    const heartbeat = calls.find((call) => call.url.endsWith("/api/inbox/heartbeat"));
    expect(JSON.parse(heartbeat!.payload!).erro).toContain("Erro ao enviar (500)");
  });

  it("a lista de enviados cabe no limite de 9 KB do Apps Script", () => {
    const many = Array.from({ length: 2000 }, (_, i) => `old${String(i).padStart(13, "0")}`);
    const { properties, error } = runScript({ threads: 60, savedIds: many });
    expect(error).toBeNull();
    const saved = JSON.parse(properties.get("enviados")!) as string[];
    expect(saved).toHaveLength(MAX_SENT_IDS);
    expect(JSON.stringify(saved).length).toBeLessThan(9 * 1024);
  });
});

describe("POST /api/inbox/heartbeat", () => {
  const request = (body: unknown, token: string | null = TOKEN) =>
    new NextRequest(`${SITE}/api/inbox/heartbeat`, {
      method: "POST",
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: JSON.stringify(body),
    });

  beforeEach(() => {
    rpc.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("registra a rodada com o erro e a versão", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    const response = await POST(request({ erro: "Erro ao enviar (500)", versao: 3 }));
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("inbox_heartbeat", { p_token: TOKEN, p_error: "Erro ao enviar (500)", p_version: 3 });
  });

  it("sem token, com token inválido ou corpo errado, recusa", async () => {
    expect((await POST(request({}, null))).status).toBe(401);
    rpc.mockResolvedValue({ data: null, error: { code: "28000" } });
    expect((await POST(request({ erro: null }))).status).toBe(401);
    expect((await POST(request({ versao: "três" }))).status).toBe(400);
  });
});

describe("estado do script", () => {
  const NOW = new Date("2026-12-07T12:00:00Z");
  const base: ScriptSettings = { hasToken: true, lastContactAt: "2026-12-07T11:55:00Z", lastError: null, lastErrorAt: null, scriptVersion: SCRIPT_VERSION };

  it("sem script, nunca rodou, ok e versão antiga", () => {
    expect(scriptHealth({ ...base, hasToken: false }, NOW)).toEqual({ state: "sem-script" });
    expect(scriptHealth({ ...base, lastContactAt: null }, NOW)).toEqual({ state: "nunca-rodou" });
    expect(scriptHealth(base, NOW)).toEqual({ state: "ok", lastContactAt: base.lastContactAt, outdated: false });
    expect(scriptHealth({ ...base, scriptVersion: null }, NOW)).toMatchObject({ state: "ok", outdated: true });
  });

  it("mais de uma hora sem rodar: parou", () => {
    expect(scriptHealth({ ...base, lastContactAt: "2026-12-07T10:30:00Z" }, NOW)).toEqual({ state: "parado", lastContactAt: "2026-12-07T10:30:00Z" });
    expect(scriptHealth({ ...base, lastContactAt: "2026-12-07T11:05:00Z" }, NOW).state).toBe("ok");
  });

  it("última rodada com erro", () => {
    expect(scriptHealth({ ...base, lastError: "Erro ao enviar (500)" }, NOW)).toMatchObject({ state: "erro", error: "Erro ao enviar (500)" });
  });
});
