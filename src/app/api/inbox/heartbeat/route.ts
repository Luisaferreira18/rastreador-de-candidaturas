import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSupabasePublicEnv } from "@/lib/env";
import type { Database } from "@/types/database";

const bodySchema = z.object({
  erro: z.string().max(2000).nullish(),
  versao: z.number().int().min(1).max(1000).nullish(),
});

/**
 * POST /api/inbox/heartbeat: o script do Google avisa, no fim de cada rodada,
 * se deu certo ou qual foi o erro. A página Conexões usa isso para dizer que o
 * script parou ou está falhando. Não guarda nada além do texto do erro.
 */
export async function POST(request: NextRequest) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return NextResponse.json({ error: "Envie o token no cabeçalho Authorization." }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corpo da requisição não é um JSON válido." }, { status: 400 });
  }
  const body = bodySchema.safeParse(json);
  if (!body.success) return NextResponse.json({ error: "Formato inválido: envie { erro, versao }." }, { status: 400 });

  const { url, publishableKey } = getSupabasePublicEnv();
  const supabase = createClient<Database>(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await supabase.rpc("inbox_heartbeat", {
    p_token: token,
    p_error: body.data.erro?.slice(0, 500) ?? null,
    p_version: body.data.versao ?? null,
  });
  if (error?.code === "28000") {
    return NextResponse.json({ error: "Token inválido. Gere um novo no app." }, { status: 401 });
  }
  if (error) {
    console.error("[inbox/heartbeat]", error);
    return NextResponse.json({ error: "Não foi possível registrar." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
