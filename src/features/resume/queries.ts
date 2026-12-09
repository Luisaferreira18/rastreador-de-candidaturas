import "server-only";
import { requireUser } from "@/features/auth/session";
import { friendlyDbError } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { resumeVersionLabel, type Resume } from "./resume";

export async function getResume(): Promise<Resume | null> {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.from("resumes").select("*").eq("user_id", user.id).maybeSingle();
  if (error) throw new Error(friendlyDbError(error, "Não foi possível carregar o currículo."));
  return data;
}

export type ResumeVersions = { current: string | null; used: string[] };

/** O currículo atual e as versões já registradas em candidaturas, para escolher no formulário. */
export async function getResumeVersions(): Promise<ResumeVersions> {
  const user = await requireUser();
  const supabase = await createClient();
  const [resume, applications] = await Promise.all([
    getResume(),
    supabase
      .from("applications")
      .select("resume_version")
      .eq("user_id", user.id)
      .not("resume_version", "is", null)
      .order("updated_at", { ascending: false })
      .limit(200),
  ]);
  if (applications.error) throw new Error(friendlyDbError(applications.error, "Não foi possível carregar os currículos usados."));
  const current = resume ? resumeVersionLabel(resume) : null;
  const used = [...new Set(applications.data.flatMap((row) => row.resume_version ?? []))].filter((version) => version !== current);
  return { current, used: used.slice(0, 20) };
}
