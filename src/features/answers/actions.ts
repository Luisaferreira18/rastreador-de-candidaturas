"use server";

import { z } from "zod";
import { getCurrentUser } from "@/features/auth/session";
import { failure, friendlyDbError, success, zodFieldErrors, type ActionResult } from "@/lib/action-result";
import { revalidateApp } from "@/lib/revalidate";
import { createClient } from "@/lib/supabase/server";
import { answerFormSchema, type AnswerFormValues } from "./answers";

const SESSION_EXPIRED = "Sua sessão expirou. Entre novamente para continuar.";
const NOT_FOUND = "Não encontramos essa resposta. Atualize a página.";
const DUPLICATED = "Você já tem uma resposta para essa pergunta.";
const idSchema = z.uuid();

/** Cria (id nulo) ou atualiza uma resposta. */
export async function saveAnswer(id: string | null, values: AnswerFormValues): Promise<ActionResult> {
  if (id !== null && !idSchema.safeParse(id).success) return failure(NOT_FOUND);
  const parsed = answerFormSchema.safeParse(values);
  if (!parsed.success) return failure("Revise a resposta.", zodFieldErrors(parsed.error));

  const user = await getCurrentUser();
  if (!user) return failure(SESSION_EXPIRED);

  const supabase = await createClient();
  const { data, error } =
    id === null
      ? await supabase.from("form_answers").insert({ ...parsed.data, user_id: user.id }).select("id")
      : await supabase
          .from("form_answers")
          .update({ ...parsed.data, updated_at: new Date().toISOString() })
          .eq("id", id)
          .eq("user_id", user.id)
          .select("id");

  if (error?.code === "23505") return failure(DUPLICATED, { question: DUPLICATED });
  if (error) return failure(friendlyDbError(error, "Não foi possível salvar a resposta."));
  if (!data || data.length === 0) return failure(NOT_FOUND);

  revalidateApp();
  return success();
}

export async function deleteAnswer(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return failure(NOT_FOUND);

  const user = await getCurrentUser();
  if (!user) return failure(SESSION_EXPIRED);

  const supabase = await createClient();
  const { data, error } = await supabase.from("form_answers").delete().eq("id", id).eq("user_id", user.id).select("id");

  if (error) return failure(friendlyDbError(error, "Não foi possível excluir a resposta."));
  if (!data || data.length === 0) return failure(NOT_FOUND);

  revalidateApp();
  return success();
}
