/**
 * Acha a parte de requisitos na descrição de uma vaga. A Gupy manda os
 * requisitos separados; no Greenhouse e no Lever eles ficam no meio do texto,
 * depois de um título que muda de empresa para empresa ("Requisitos", "O que
 * buscamos", "Quem é você", "Who you are"). Sem título conhecido, nada volta.
 */

import type { WorkModel } from "@/lib/options";
import { detectWorkModel } from "./classify";
import { fold } from "./text";

/** O bastante para consultar depois, sem encher as observações. */
export const MAX_REQUIREMENTS = 3_000;

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: " ",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  ndash: "–",
  mdash: "—",
  bull: "•",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
};

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d{1,6});/g, (_, code: string) => String.fromCodePoint(Math.min(Number(code), 0x10ffff)))
    .replace(/&([a-z]+);/gi, (whole, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? whole)
    .replace(/&amp;/g, "&");
}

/** HTML em linhas: cada parágrafo e cada item de lista ("- item") numa linha. */
export function htmlToLines(html: string): string[] {
  const lines = decodeEntities(
    html
      .replace(/\s+/g, " ")
      .replace(/<li\b[^>]*>/gi, "\n- ")
      .replace(/<\/(?:p|div|h[1-6]|ul|ol|li)>|<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .split("\n")
    .map((line) => line.replace(/[\s ​]+/g, " ").trim());

  const result: string[] = [];
  for (const line of lines) {
    if (!line) continue;
    // <li><p>texto</p></li>: o travessão ficou sozinho na linha de cima.
    if (result.at(-1) === "-") result[result.length - 1] = `- ${line.replace(/^[-•]\s*/, "")}`;
    else result.push(line.replace(/^[•·]\s*/, "- "));
  }
  return result.filter((line) => line !== "-");
}

const START =
  /requisit|\b(?:perfil|o) que (?:buscamos|procuramos|esperamos|voce precisa|e preciso)|esperamos de voce|\bquem (?:e voce|buscamos|procuramos)|\be essencial\b|indispensa|obrigatori|mandatori|qualificac|competencias|requirement|qualification|\bwho you are\b|\bwhat you(?:['’]ll| will)? need\b|\bwhat you bring\b|must[- ]have|looking for|great for this role/;
const STOP =
  /diferencia|desejave|nice to have|stand out|beneficio|benefit|oferec|\boffer|\bsobre\b|\babout\b|etapas|processo seletivo|como participar|modelo de trabalho|carga horaria|\blocal\b|localizacao|responsabilidade|responsibilit|dia a dia|day-to-day|desafios|atividades|diversidade|diversity|inclus|privacidade|equal opportunity|\bwhy\b|cultura|remuneracao|salario|salary|interested|what you(?:['’]ll| will) do|seu impacto|your impact|informacoes adicionais|^#li-/;

/** Título de seção: linha curta, fora de lista e sem ponto final. */
function isHeading(line: string): boolean {
  return line.length <= 90 && !line.startsWith("- ") && !/[.;,]$/.test(line);
}

export function isRequirementsHeading(line: string): boolean {
  const value = fold(line);
  return isHeading(line) && START.test(value) && !/diferencia|desejave|nice to have/.test(value);
}

/** Junta as linhas (sem repetir o título "Requisitos") e corta no fim de uma linha. */
export function joinRequirements(lines: string[]): string | null {
  let text = "";
  for (const line of lines) {
    if (!text && /^\W*(?:pre-?)?requisitos?\W*$/.test(fold(line))) continue;
    if (text.length + line.length + 1 > MAX_REQUIREMENTS) {
      if (!text) return line.slice(0, MAX_REQUIREMENTS);
      return `${text}\n…`;
    }
    text += text ? `\n${line}` : line;
  }
  return text || null;
}

export function findRequirements(lines: string[]): string | null {
  const start = lines.findIndex(isRequirementsHeading);
  if (start === -1) return null;
  const found: string[] = [];
  for (const line of lines.slice(start + 1)) {
    // "Obrigatórios:" logo depois de "O que buscamos" continua a mesma parte.
    if (isHeading(line) && STOP.test(fold(line)) && !isRequirementsHeading(line)) break;
    found.push(line);
  }
  return joinRequirements(found);
}

/**
 * Modelo de trabalho escrito na descrição: a etiqueta que as empresas põem para
 * o LinkedIn ("#LI-HYBRID") ou a parte "Modelo de trabalho". O resto do texto
 * não conta: "auxílio home office" não quer dizer que a vaga é remota.
 */
export function findWorkModel(lines: string[]): WorkModel | null {
  const tags = new Set(lines.flatMap((line) => line.match(/#LI-(?:remote|hybrid|on-?site)\b/gi) ?? []).map((tag) => detectWorkModel(tag.slice(4))));
  if (tags.size === 1) return [...tags][0];
  const index = lines.findIndex((line) => line.length <= 160 && /\bmodelo de (?:trabalho|atuacao)\b/.test(fold(line)));
  if (index === -1) return null;
  return detectWorkModel(lines[index]) ?? detectWorkModel((lines[index + 1] ?? "").slice(0, 40));
}
