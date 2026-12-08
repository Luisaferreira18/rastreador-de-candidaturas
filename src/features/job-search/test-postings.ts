/**
 * Anúncios de teste que escapam para a listagem pública: empresa "Teste",
 * "vaga teste" no título ou o nome de uma pessoa entre parênteses (anúncio
 * montado para alguém, como "Assistente de Dados (NOME SOBRENOME)").
 * "Analista de Testes", "QA Tester" e "Teste de Software" são vagas de verdade.
 */

import { looksLikePersonName } from "@/lib/person-name";
import { findCities } from "./brazil";
import { fold } from "./text";

const TEST_COMPANY = /^(?:empresa )?(?:teste|testes|test|testing|demo|exemplo)(?: (?:empresa|ltda|sa|gupy|\d+))?$/;
const TEST_TITLE =
  /\b(?:vaga|anuncio|publicacao|job|posting|processo) (?:de )?(?:teste|test)\b|\b(?:teste|test)\s*[-–:]?\s*(?:nao (?:se )?candidat|desconsider|ignor|do not apply)|[[(]\s*(?:teste|test)\s*[\])]|^\s*(?:teste|test)\s*\d*\s*$/;

function nameInParentheses(title: string): boolean {
  for (const match of title.matchAll(/\(([^()]{3,60})\)/g)) {
    const inside = match[1].trim();
    // Sem barra, hífen nem números: "Santos/SP" e "Campo Grande - RJ" são lugares.
    if (/[/\d–-]/.test(inside) || findCities(inside).length > 0) continue;
    if (looksLikePersonName(inside)) return true;
  }
  return false;
}

/** Motivo para a vaga sair da lista, ou null se parece uma vaga de verdade. */
export function testPostingReason(job: { company: string; title: string }): string | null {
  if (TEST_COMPANY.test(fold(job.company).trim())) return "Anúncio de teste";
  if (TEST_TITLE.test(fold(job.title))) return "Anúncio de teste";
  if (nameInParentheses(job.title)) return "Anúncio com nome de pessoa no título";
  return null;
}
