/**
 * Anúncios de teste que escapam para a listagem pública: empresa "Teste",
 * "vaga teste" no título ou o nome de uma pessoa entre parênteses (anúncio
 * montado para alguém, como "Assistente de Dados (NOME SOBRENOME)").
 * "Analista de Testes", "QA Tester" e "Teste de Software" são vagas de verdade.
 */

import { findCities } from "./brazil";
import { fold } from "./text";

const TEST_COMPANY = /^(?:empresa )?(?:teste|testes|test|testing|demo|exemplo)(?: (?:empresa|ltda|sa|gupy|\d+))?$/;
const TEST_TITLE =
  /\b(?:vaga|anuncio|publicacao|job|posting|processo) (?:de )?(?:teste|test)\b|\b(?:teste|test)\s*[-–:]?\s*(?:nao (?:se )?candidat|desconsider|ignor|do not apply)|[[(]\s*(?:teste|test)\s*[\])]|^\s*(?:teste|test)\s*\d*\s*$/;

/**
 * Primeiros nomes frequentes no Brasil (sem acento). Ficam de fora os que são
 * também palavras ou cidades comuns em título de vaga: Rosa, Vitória, Luz...
 */
const FIRST_NAMES = new Set(
  (
    "ana maria julia juliana mariana gabriela beatriz larissa leticia amanda bruna camila carolina fernanda " +
    "isabela isabella laura luiza luisa lavinia livia manuela sophia sofia alice helena valentina heloisa " +
    "giovanna giovana yasmin rafaela bianca jessica patricia aline vanessa tatiana renata adriana claudia " +
    "daniela debora eduarda emanuelly isadora lara luana marcela natalia nicole paula priscila raquel sabrina " +
    "sarah sara stephanie thais thaynara vitoria joana kamila karina kelly lorena milena monique " +
    "joao jose pedro lucas gabriel matheus mateus rafael guilherme gustavo felipe bruno leonardo rodrigo " +
    "thiago tiago diego eduardo fernando marcelo carlos paulo andre ricardo daniel vinicius henrique arthur " +
    "enzo davi bernardo heitor lorenzo miguel samuel caio igor renan luiz luis antonio francisco marcos " +
    "fabio sergio alexandre leandro julio cesar otavio murilo nicolas joaquim benicio emanuel vitor victor " +
    "wesley william kaique kaio yuri ruan italo hugo raul elias"
  ).split(/\s+/),
);

/** Palavras que aparecem entre parênteses em título de vaga e não são nome. */
const NOT_NAME = /\b(?:vaga|vagas|remoto|remote|hibrido|presencial|pcd|pessoa|pessoas|banco|talentos|estagio|temporari|efetiv|clt|pj|home|office|zona|regiao|interno|externo|afirmativa|exclusiva)\b/;

function nameInParentheses(title: string): boolean {
  for (const match of title.matchAll(/\(([^()]{3,60})\)/g)) {
    const inside = match[1].trim();
    // Nome: 2 a 5 palavras só com letras, sem barra, hífen nem números ("Santos/SP", "Campo Grande - RJ").
    if (!/^[\p{L}]+(?: [\p{L}]+){1,4}$/u.test(inside)) continue;
    const words = fold(inside).split(" ");
    if (!FIRST_NAMES.has(words[0]) || NOT_NAME.test(words.join(" "))) continue;
    if (findCities(inside).length > 0) continue;
    return true;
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
