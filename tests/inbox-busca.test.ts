import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GMAIL_QUERY, buildAppsScript } from "@/features/inbox/apps-script";

const rpc = vi.fn();
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://exemplo.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_teste";
const { GET } = await import("@/app/api/inbox/busca/route");

const TOKEN = "token-pessoal-com-tamanho-suficiente";
const request = (token?: string) =>
  new NextRequest("http://localhost/api/inbox/busca", { headers: token ? { authorization: `Bearer ${token}` } : {} });

describe("GET /api/inbox/busca", () => {
  beforeEach(() => {
    rpc.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("devolve a busca atual e registra o contato do script", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    const response = await GET(request(TOKEN));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ busca: GMAIL_QUERY });
    expect(rpc).toHaveBeenCalledWith("inbox_touch", { p_token: TOKEN });
  });

  it("sem token ou com token inválido, responde 401", async () => {
    expect((await GET(request())).status).toBe(401);
    rpc.mockResolvedValue({ data: null, error: { code: "28000" } });
    expect((await GET(request("token-errado-com-tamanho-suficiente"))).status).toBe(401);
  });

  it("se não der para registrar o contato, a busca ainda chega", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "função não encontrada" } });
    const response = await GET(request(TOKEN));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ busca: GMAIL_QUERY });
  });
});

describe("script do Google", () => {
  const script = buildAppsScript({ site: "https://exemplo.app", token: "rdc_teste" });

  it("pergunta a busca ao app em cada rodada e usa a própria se o app não responder", () => {
    expect(script).toContain('CONFIG.site + "/api/inbox/busca?v="');
    expect(script).toContain("const busca = buscaAtual();");
    expect(script).toContain("buscarConversas(busca +");
    expect(script).toContain("|| BUSCA");
  });

  it("para de rodar com token inválido", () => {
    expect(script).toMatch(/getResponseCode\(\) === 401\) \{\s*console\.log\("Token inválido/);
  });

  it("procura também os e-mails da Gupy em gupy.com.br", () => {
    expect(GMAIL_QUERY).toContain("gupy.com.br");
  });
});
