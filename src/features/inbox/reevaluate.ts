/**
 * Relê, com as regras atuais, o que já está guardado na caixa de entrada: as
 * melhorias do leitor valem também para os e-mails antigos. Só há o trecho da
 * mensagem (400 caracteres), então a releitura completa o que faltava e não
 * troca a empresa, o cargo ou a etapa que já tinham sido entendidos. A exceção
 * é o "cargo" que é só um pedaço de frase ("Fazer parte da Falconi").
 */

import { timestampToISODate } from "@/lib/format";
import type { Tables, TablesUpdate } from "@/types/database";
import { UNFINISHED_TASK, isOffTopic, isPlausibleRole, parseMessage, parseSender } from "./parser";

export type StoredItem = Pick<
  Tables<"inbox_items">,
  "source" | "sender" | "subject" | "snippet" | "received_at" | "kind" | "suggested_stage" | "company" | "role_title" | "task_title"
>;

export type Reevaluation = { action: "ignorar" } | { action: "atualizar"; patch: TablesUpdate<"inbox_items"> } | null;

export function reevaluate(item: StoredItem): Reevaluation {
  // Mensagem colada foi escolha da pessoa.
  if (item.source !== "email") return null;
  const subject = item.subject ?? "";
  const body = item.snippet ?? "";
  if (isOffTopic(parseSender(item.sender), subject, body)) return { action: "ignorar" };

  const parsed = parseMessage({ from: item.sender, subject, body, receivedOn: timestampToISODate(item.received_at) });
  const patch: TablesUpdate<"inbox_items"> = {};
  if (!item.company && parsed.company) patch.company = parsed.company;
  const storedRole = item.role_title && isPlausibleRole(item.role_title) ? item.role_title : null;
  if (!storedRole && parsed.roleTitle !== item.role_title) patch.role_title = parsed.roleTitle;

  const unfinished = parsed.taskTitle === UNFINISHED_TASK && item.task_title !== UNFINISHED_TASK;
  const understoodNow = item.kind === "outro" && parsed.kind !== "outro";
  if (parsed.relevant && (unfinished || understoodNow)) {
    patch.kind = parsed.kind;
    patch.suggested_stage = parsed.stage;
    patch.task_title = parsed.taskTitle;
    patch.due_date = parsed.dueDate;
    // Lido só pelo trecho: espera a confirmação da pessoa.
    patch.confidence = "media";
  }
  return Object.keys(patch).length > 0 ? { action: "atualizar", patch } : null;
}
