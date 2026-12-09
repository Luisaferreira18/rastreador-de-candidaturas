import "server-only";
import { requireUser } from "@/features/auth/session";
import { friendlyDbError } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/types/database";
import type { JobLead } from "./lead";
import { parseStats } from "./run";
import type { SearchStats } from "./types";

export type JobSearchData = {
  profile: Tables<"job_profiles"> | null;
  stats: SearchStats | null;
  /** "nova" são só as abertas; as que fecharam depois de sugeridas ficam em "encerrada". */
  leads: { nova: JobLead[]; adicionada: JobLead[]; descartada: JobLead[]; encerrada: JobLead[] };
};

function loadError(error: unknown): Error {
  return new Error(friendlyDbError(error, "Não foi possível carregar as vagas sugeridas."));
}

export async function getJobSearchData(): Promise<JobSearchData> {
  const user = await requireUser();
  const supabase = await createClient();

  const leadsWith = (status: JobLead["status"], limit: number) => {
    const query = supabase.from("job_leads").select("*").eq("user_id", user.id).eq("status", status);
    return status === "nova"
      ? query.order("score", { ascending: false }).order("found_at", { ascending: false }).limit(limit)
      : query.order("resolved_at", { ascending: false }).limit(limit);
  };

  const [profile, nova, adicionada, descartada, encerrada] = await Promise.all([
    supabase.from("job_profiles").select("*").eq("user_id", user.id).maybeSingle(),
    leadsWith("nova", 150).is("closed_at", null),
    leadsWith("adicionada", 50),
    leadsWith("descartada", 50),
    supabase
      .from("job_leads")
      .select("*")
      .eq("user_id", user.id)
      .eq("status", "nova")
      .not("closed_at", "is", null)
      .order("closed_at", { ascending: false })
      .limit(50),
  ]);
  for (const result of [profile, nova, adicionada, descartada, encerrada]) {
    if (result.error) throw loadError(result.error);
  }

  return {
    profile: profile.data,
    stats: parseStats(profile.data?.last_run_stats ?? null),
    leads: {
      nova: nova.data ?? [],
      adicionada: adicionada.data ?? [],
      descartada: descartada.data ?? [],
      encerrada: encerrada.data ?? [],
    },
  };
}

export async function getJobProfile(): Promise<Tables<"job_profiles"> | null> {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.from("job_profiles").select("*").eq("user_id", user.id).maybeSingle();
  if (error) throw loadError(error);
  return data;
}

/** Quantas vagas novas e ainda abertas esperam (para o número no menu). */
export async function countNewLeads(): Promise<number> {
  const user = await requireUser();
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("job_leads")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("status", "nova")
    .is("closed_at", null);
  if (error) return 0;
  return count ?? 0;
}
