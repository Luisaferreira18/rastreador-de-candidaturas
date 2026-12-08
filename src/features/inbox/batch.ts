/**
 * Sugestões parecidas com uma, para ignorar em lote: do mesmo remetente (pelo
 * endereço; no de plataforma, pelo endereço e pelo nome) ou do mesmo tipo
 * ("Outro", "Teste online").
 */

import { normalize, parseSender } from "./parser";

export type BatchBy = "remetente" | "tipo";

type Item = { id: string; sender: string | null; kind: string };

/** Endereço que a plataforma usa para todas as empresas ("Nuvem Pay <noreply@gupy.io>"). */
const SHARED_ADDRESS = /^(?:no-?reply|notifications?|nao-?responda|naoresponda|do-?not-?reply|mailer|alerts?)\b/;

/**
 * Quem mandou: o endereço; num endereço de plataforma, o endereço e o nome
 * (senão, ignorar "noreply@gupy.io" ignoraria todas as empresas da Gupy).
 */
function senderKey(sender: string | null): string | null {
  const { email, name } = parseSender(sender);
  if (!email) return null;
  return SHARED_ADDRESS.test(email) ? `${email}|${normalize(name ?? "")}` : email;
}

/** Ids das sugestões pendentes iguais a `target` no critério escolhido (incluindo ela). */
export function similarItems(target: Item, pending: readonly Item[], by: BatchBy): string[] {
  if (by === "tipo") return pending.filter((item) => item.kind === target.kind).map((item) => item.id);
  const key = senderKey(target.sender);
  if (!key) return [target.id];
  return pending.filter((item) => senderKey(item.sender) === key).map((item) => item.id);
}

/** Quantas há de cada critério, para mostrar no menu ("Ignorar as 4 deste remetente"). */
export function similarCounts(target: Item, pending: readonly Item[]): Record<BatchBy, number> {
  return { remetente: similarItems(target, pending, "remetente").length, tipo: similarItems(target, pending, "tipo").length };
}
