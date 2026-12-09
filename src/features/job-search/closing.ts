/**
 * Vagas sugeridas que fecharam depois de entrar na lista. Uma vaga "nova" é
 * conferida no máximo uma vez a cada 20 horas, no cron diário e ao abrir a
 * página de vagas:
 * - prazo vencido: encerrada, sem precisar baixar nada;
 * - Gupy: a vaga fechada redireciona para a página inicial de carreiras da
 *   empresa; a aberta tem "status":"published" junto do código da vaga;
 * - Lever e Greenhouse: a API pública da vaga responde 404.
 * Na dúvida (erro de rede, formato novo, LinkedIn), a vaga continua aberta.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { todayISO } from "@/lib/format";
import type { Database } from "@/types/database";
import { COMPANY_BOARDS } from "./boards";
import type { JobLead } from "./lead";
import { fetchPage as defaultFetchPage, mapLimit, type FetchPage } from "./sources/http";
import { fold } from "./text";
import type { LeadClosedReason } from "./types";

/** Não confere a mesma vaga duas vezes no mesmo dia. */
export const CHECK_INTERVAL_MS = 20 * 60 * 60 * 1000;
/** Ao abrir a página: poucas vagas por vez, para a tela não esperar. */
export const PAGE_CHECK_LIMIT = 15;
/** No cron, por pessoa. */
export const CRON_CHECK_LIMIT = 60;
const CONCURRENCY = 4;

export type LeadToCheck = Pick<JobLead, "id" | "source" | "external_id" | "url" | "company" | "deadline">;
export type SourceVerdict = "aberta" | "encerrada" | "desconhecido";
/** Para não baixar a mesma vaga duas vezes quando várias pessoas a receberam. */
export type VerdictCache = Map<string, Promise<SourceVerdict>>;

export function deadlinePassed(deadline: string | null, today: string): boolean {
  return deadline !== null && deadline < today;
}

/** "https://jobs.lever.co/ciandt/<id>" → endereço da API pública da vaga. */
export function leverApiUrl(url: string): string | null {
  // As contas da Europa têm API própria: na outra, a vaga aberta responderia 404.
  const match = /^https:\/\/jobs\.(eu\.)?lever\.co\/([a-z0-9-]+)\/([0-9a-f-]{36})(?:[/?#]|$)/i.exec(url);
  return match ? `https://api.${match[1]?.toLowerCase() ?? ""}lever.co/v0/postings/${match[2]}/${match[3]}` : null;
}

/** A página do Greenhouse pode ser o próprio site da empresa: aí vale a lista pronta. */
export function greenhouseApiUrl(lead: Pick<LeadToCheck, "url" | "external_id" | "company">): string | null {
  if (!/^\d+$/.test(lead.external_id)) return null;
  const fromUrl = /^https:\/\/(?:job-)?boards\.greenhouse\.io\/([a-z0-9-]+)\/jobs\/\d+/i.exec(lead.url)?.[1];
  const fromList = COMPANY_BOARDS.find(
    (board) => board.source === "greenhouse" && fold(board.company) === fold(lead.company),
  )?.slug;
  const slug = fromUrl ?? fromList;
  return slug ? `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs/${lead.external_id}` : null;
}

/** Lê a página da Gupy: aberta, encerrada ou não dá para dizer. */
export function gupyVerdict(page: { status: number; url: string; text: string }, jobId: string): SourceVerdict {
  if (page.status === 404) return "encerrada";
  if (page.status !== 200) return "desconhecido";
  let path: string;
  try {
    path = new URL(page.url).pathname;
  } catch {
    return "desconhecido";
  }
  // Vaga fechada: a Gupy manda para a página inicial de carreiras da empresa.
  if (!/^\/jobs?\//.test(path)) return "encerrada";
  const status = new RegExp(`"status":"([a-z_]+)","code":"\\d+-${jobId}"`).exec(page.text)?.[1];
  if (status === "published") return "aberta";
  if (status && /^(closed|canceled|cancelled|frozen|finished|archived)$/.test(status)) return "encerrada";
  return "desconhecido";
}

/** Pergunta à fonte se a vaga ainda está no ar. */
export async function checkAtSource(lead: LeadToCheck, fetchPage: FetchPage): Promise<SourceVerdict> {
  try {
    if (lead.source === "gupy") {
      if (!/^\d+$/.test(lead.external_id) || !/^https:\/\/[a-z0-9-]+\.gupy\.io\//i.test(lead.url)) return "desconhecido";
      return gupyVerdict(await fetchPage(lead.url), lead.external_id);
    }
    const api = lead.source === "lever" ? leverApiUrl(lead.url) : lead.source === "greenhouse" ? greenhouseApiUrl(lead) : null;
    if (!api) return "desconhecido";
    const page = await fetchPage(api);
    if (page.status === 404) return "encerrada";
    return page.status === 200 ? "aberta" : "desconhecido";
  } catch {
    // Rede fora ou tempo esgotado: tenta de novo na próxima conferência.
    return "desconhecido";
  }
}

export type ClosingResult = { checked: number; closed: number };

/**
 * Confere as vagas novas de uma pessoa que não foram vistas nas últimas 20
 * horas e marca as encerradas. Funciona com a sessão da pessoa (RLS) e com o
 * cliente administrativo do cron.
 */
export async function checkLeadsForUser(
  supabase: SupabaseClient<Database>,
  userId: string,
  options: { limit: number; fetchPage?: FetchPage; cache?: VerdictCache; today?: string; now?: Date },
): Promise<ClosingResult> {
  const now = options.now ?? new Date();
  const today = options.today ?? todayISO(now);
  const nowIso = now.toISOString();
  const fetchPage = options.fetchPage ?? defaultFetchPage;

  // Prazo vencido não precisa de download: fecha todas de uma vez.
  const expired = await supabase
    .from("job_leads")
    .update({ closed_at: nowIso, closed_reason: "prazo", checked_at: nowIso })
    .eq("user_id", userId)
    .eq("status", "nova")
    .is("closed_at", null)
    .lt("deadline", today)
    .select("id");
  if (expired.error) throw expired.error;

  const cutoff = new Date(now.getTime() - CHECK_INTERVAL_MS).toISOString();
  const { data, error } = await supabase
    .from("job_leads")
    .select("id, source, external_id, url, company, deadline")
    .eq("user_id", userId)
    .eq("status", "nova")
    .is("closed_at", null)
    .neq("source", "linkedin")
    .or(`checked_at.is.null,checked_at.lt."${cutoff}"`)
    .order("checked_at", { ascending: true, nullsFirst: true })
    .limit(options.limit);
  if (error) throw error;
  const leads = (data ?? []) as LeadToCheck[];

  const verdicts = await mapLimit(leads, CONCURRENCY, (lead) => {
    const key = `${lead.source}:${lead.external_id}`;
    const cached = options.cache?.get(key);
    if (cached) return cached;
    const pending = checkAtSource(lead, fetchPage);
    options.cache?.set(key, pending);
    return pending;
  });

  const closedIds = leads.filter((_, index) => verdicts[index] === "encerrada").map((lead) => lead.id);
  const otherIds = leads.filter((_, index) => verdicts[index] !== "encerrada").map((lead) => lead.id);
  if (closedIds.length > 0) {
    const reason: LeadClosedReason = "fonte";
    const { error: closeError } = await supabase
      .from("job_leads")
      .update({ closed_at: nowIso, closed_reason: reason, checked_at: nowIso })
      .in("id", closedIds)
      .eq("user_id", userId);
    if (closeError) throw closeError;
  }
  if (otherIds.length > 0) {
    const { error: touchError } = await supabase
      .from("job_leads")
      .update({ checked_at: nowIso })
      .in("id", otherIds)
      .eq("user_id", userId);
    if (touchError) throw touchError;
  }

  return { checked: leads.length + (expired.data?.length ?? 0), closed: closedIds.length + (expired.data?.length ?? 0) };
}
