import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { GMAIL_QUERY } from "@/features/inbox/apps-script";
import { getSupabasePublicEnv } from "@/lib/env";
import type { Database } from "@/types/database";

/**
 * GET /api/inbox/busca: o script do Google pergunta, a cada rodada, o que
 * procurar no Gmail. Assim, melhorias na busca chegam sem colar o script de
 * novo. De quebra, registra o contato para a tela de conexão mostrar
 * "Conectado".
 */
export async function GET(request: NextRequest) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return NextResponse.json({ error: "Envie o token no cabeçalho Authorization." }, { status: 401 });
  }

  const { url, publishableKey } = getSupabasePublicEnv();
  const supabase = createClient<Database>(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await supabase.rpc("inbox_touch", { p_token: token });
  if (error?.code === "28000") {
    return NextResponse.json({ error: "Token inválido. Gere um novo no app." }, { status: 401 });
  }
  // Sem registrar o contato, a busca ainda vale: o script não pode parar por isso.
  if (error) console.error("[inbox/busca]", error);

  return NextResponse.json({ busca: GMAIL_QUERY }, { headers: { "cache-control": "no-store" } });
}
