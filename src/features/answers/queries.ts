import "server-only";
import { requireUser } from "@/features/auth/session";
import { friendlyDbError } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import type { FormAnswer } from "./answers";

export async function listAnswers(): Promise<FormAnswer[]> {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.from("form_answers").select("*").eq("user_id", user.id).order("created_at");
  if (error) throw new Error(friendlyDbError(error, "Não foi possível carregar suas respostas. Tente atualizar a página."));
  return data;
}
