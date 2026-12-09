/**
 * Nota de compatibilidade (0 a 100) entre um edital e o perfil de concursos,
 * por regras simples e explicáveis, no estilo da nota das vagas:
 *
 *   Cargo e área 40 · Escolaridade 20 · Local 20 · Salário 10 · Banca 10
 *
 * Ficam de fora, em vez de ganhar nota baixa: inscrições encerradas, esfera
 * fora do perfil, escolaridade acima da pessoa e outra cidade ou estado (para
 * quem não aceita mudar).
 */

import { educationRank, sphereLabel } from "@/lib/concurso-options";
import { formatCurrencyCompact, formatDayCount } from "@/lib/format";
import { isPlausibleRole } from "../notice-parser";
import { daysUntil } from "../schedule";
import type { CatalogNotice, ConcursoSearchProfile, NoticeMatch } from "./types";

export const MIN_CONCURSO_SCORE = 55;
const WEIGHTS = { role: 40, education: 20, place: 20, salary: 10, board: 10 } as const;

const fold = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Áreas com os jeitos de aparecer no nome do cargo. Em TI, "desenvolvimento",
 * "suporte", "redes" e "infraestrutura" só valem com o complemento: sozinhos,
 * pegam "Desenvolvimento Infantil", "Suporte em Saúde" e "Redes de Esgoto".
 */
const AREA_SYNONYMS: Record<string, string[]> = {
  ti: [
    "ti", "tic", "tecnologia da informacao", "informatica", "sistemas", "software", "dados", "seguranca da informacao",
    "desenvolvimento de sistemas", "desenvolvimento de software", "desenvolvimento web",
    "suporte tecnico", "suporte de ti", "suporte em ti", "suporte em informatica",
    "redes de computadores", "infraestrutura de ti", "infraestrutura tecnologica",
  ],
  tecnologia: ["ti", "tic", "tecnologia da informacao", "informatica", "sistemas", "software", "dados"],
  dados: ["dados", "ciencia de dados", "estatistica", "analise de dados", "bi"],
  administrativa: ["administrativ", "administracao", "gestao", "secretari"],
  juridica: ["juridic", "direito", "judiciaria", "procurador", "advog"],
  saude: ["saude", "enfermag", "medic", "farmac", "nutri", "fisioter", "odonto", "psicolog"],
  educacao: ["professor", "docente", "magisterio", "educacao", "pedagog", "ensino"],
  contabil: ["contab", "contador", "financ", "auditor", "controle", "economista"],
  engenharia: ["engenh", "arquitet"],
  seguranca: ["policia", "policial", "guarda", "seguranca publica", "agente penitenciario", "bombeiro"],
};

function containsWord(haystack: string, needle: string): boolean {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Prefixo de palavra ("administrativ" acha "administrativa"); siglas curtas, palavra inteira.
  const ending = needle.length <= 3 ? "(?![a-z0-9])" : "";
  return new RegExp(`(?<![a-z0-9])${escaped}${ending}`).test(haystack);
}

function areaMatches(title: string, area: string): boolean {
  const key = fold(area).trim();
  const terms = AREA_SYNONYMS[key] ?? [key];
  return terms.some((term) => containsWord(title, term));
}

function roleMatches(title: string, role: string): boolean {
  const words = fold(role).split(/\s+/).filter((word) => word.length >= 2);
  return words.length > 0 && words.every((word) => containsWord(title, word.length > 5 ? word.slice(0, -1) : word));
}

/** O cargo do edital que mais combina com o perfil, e quanto combina (0 a 1). */
export function bestRole(notice: CatalogNotice, profile: ConcursoSearchProfile) {
  // Editais lidos antes da correção podem ter frases guardadas como cargo: essas não contam.
  const roles = notice.roles.filter((role) => isPlausibleRole(role.title));
  const candidates = roles.length > 0 ? roles : [{ title: notice.title ?? notice.organ, education: null }];
  let best = { role: candidates[0], fraction: 0, matchedRole: false, matchedArea: false };
  for (const candidate of candidates) {
    const title = fold(candidate.title);
    const matchedRole = profile.roles.some((role) => roleMatches(title, role));
    const matchedArea = profile.areas.some((area) => areaMatches(title, area));
    const parts = [profile.roles.length > 0 ? matchedRole : null, profile.areas.length > 0 ? matchedArea : null].filter(
      (part): part is boolean => part !== null,
    );
    const fraction = parts.length === 0 ? 0.5 : parts.filter(Boolean).length / parts.length;
    if (fraction > best.fraction) best = { role: candidate, fraction, matchedRole, matchedArea };
  }
  return best;
}

const placeOf = (city: string) => {
  const [name, uf] = city.split("/").map((part) => part.trim());
  return { name: fold(name), uf: uf?.toUpperCase() ?? null };
};

/**
 * Estado de um órgão federal pelo nome, quando o edital não diz a cidade:
 * "Universidade Federal de Goiás", "Instituto Federal Goiano", "IFSULDEMINAS",
 * "Universidade Federal Fluminense". Órgão nacional (CGU, Receita) fica sem.
 */
const ORGAN_STATES: readonly [RegExp, string][] = [
  [/\bacre\b|\bacrean/, "AC"], [/\balagoas\b|\balagoan/, "AL"], [/\bamapa\b|\bamapaens/, "AP"], [/\bamazonas\b|\bamazonens/, "AM"],
  [/\bbahia\b|\bbaian/, "BA"], [/\bceara\b|\bcearens/, "CE"], [/\bdistrito federal\b|\bbrasilia\b|\bunb\b/, "DF"],
  [/\bespirito santo\b|\bcapixaba/, "ES"], [/\bgoias\b|\bgoian[oa]\b|\bufg\b/, "GO"], [/\bmaranhao\b|\bmaranhens/, "MA"],
  [/\bmato grosso do sul\b|\bsul-mato-grossens|\bufms\b/, "MS"], [/\bmato grosso\b(?! do sul)|\bmato-grossens/, "MT"],
  [/\bminas gerais\b|\bminei?r[oa]\b|\bsul de minas\b|\bsuldeminas\b|\bufmg\b|\bcefet-mg\b/, "MG"],
  [/\bpara\b(?!ib|na)|\bparaens|\bufpa\b/, "PA"], [/\bparaiba\b|\bparaiban/, "PB"], [/\bparana\b|\bparanaens/, "PR"],
  [/\bpernambuco\b|\bpernambucan/, "PE"], [/\bpiaui\b|\bpiauiens/, "PI"], [/\brio de janeiro\b|\bfluminens|\bufrj\b|\bunirio\b/, "RJ"],
  [/\brio grande do norte\b|\bpotiguar|\bufrn\b/, "RN"], [/\brio grande do sul\b|\bgauch|\bsul-rio-grandens|\bufrgs\b/, "RS"],
  [/\brondonia\b|\brondoniens/, "RO"], [/\broraima\b|\broraimens/, "RR"], [/\bsanta catarina\b|\bcatarinens|\bufsc\b/, "SC"],
  [/\bsao paulo\b|\bpaulista\b|\bunifesp\b|\bufscar\b/, "SP"], [/\bsergipe\b|\bsergipan/, "SE"], [/\btocantins\b|\btocantinens/, "TO"],
];

export function organState(notice: Pick<CatalogNotice, "organ" | "title">): string | null {
  const text = fold(`${notice.organ} ${notice.title ?? ""}`);
  // Só órgãos ligados a um lugar: universidade, instituto, hospital, tribunal regional...
  if (!/universidade|instituto federal|\bif[a-z]|centro federal|\bcefet|hospital|tribunal regional|\btr[tfe]\b|superintendencia|\buf[a-z]{1,4}\b/.test(text)) {
    return null;
  }
  return ORGAN_STATES.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

/** Local: a cidade da vaga contra as cidades e os estados do perfil. */
function placeScore(
  notice: CatalogNotice,
  profile: ConcursoSearchProfile,
): { excluded: string } | { score: number; reason: string; warning?: string } {
  // Federal sem cidade: o estado do órgão, quando o nome diz (campus de universidade e instituto).
  const state = notice.state ?? (notice.sphere === "federal" && !notice.city ? organState(notice) : null);
  if (!notice.city && !state) {
    if (notice.sphere === "federal" && !profile.acceptsRelocation && (profile.cities.length > 0 || profile.states.length > 0)) {
      return { score: 0.8, reason: sphereLabel("federal"), warning: "Federal: confira a cidade de lotação no edital" };
    }
    return { score: 0.8, reason: notice.sphere ? sphereLabel(notice.sphere) : "Local não informado" };
  }
  const cities = profile.cities.map(placeOf);
  const states = new Set([...profile.states, ...cities.flatMap((city) => (city.uf ? [city.uf] : []))]);
  const where = [notice.city, state].filter(Boolean).join("/");
  if (cities.length === 0 && states.size === 0) return { score: 0.7, reason: where };

  if (notice.city && cities.some((city) => city.name === fold(notice.city!) && (!city.uf || city.uf === state))) {
    return { score: 1, reason: where };
  }
  if (state && states.has(state)) {
    if (cities.length === 0) return { score: 1, reason: where };
    // Estado do órgão federal sem a cidade: pode ser um campus perto ou longe.
    if (!notice.city) return { score: 0.6, reason: where, warning: "Confira a cidade de lotação no edital" };
    if (profile.acceptsRelocation) return { score: 0.6, reason: `${where} (aceita mudar)` };
    return { excluded: "Em outra cidade" };
  }
  return profile.acceptsRelocation ? { score: 0.3, reason: `${where} (aceita mudar)` } : { excluded: "Em outro estado" };
}

export function scoreNotice(notice: CatalogNotice, profile: ConcursoSearchProfile, today: string): NoticeMatch {
  // Inscrições
  const ends = notice.dates.filter((item) => item.kind === "inscricao_fim").map((item) => item.date).sort();
  const registrationEnd = ends[ends.length - 1] ?? null;
  if (registrationEnd && registrationEnd < today) return { excluded: true, reason: "Inscrições encerradas" };

  if (notice.sphere && !profile.spheres.includes(notice.sphere)) {
    return { excluded: true, reason: `Concurso ${sphereLabel(notice.sphere).toLowerCase()}` };
  }

  const role = bestRole(notice, profile);
  if ((profile.roles.length > 0 || profile.areas.length > 0) && role.fraction === 0) {
    return { excluded: true, reason: "Cargo fora do perfil" };
  }

  const education = role.role.education;
  if (education && educationRank(education) > educationRank(profile.education)) {
    return { excluded: true, reason: education === "superior" ? "Exige nível superior" : "Exige escolaridade maior" };
  }

  const place = placeScore(notice, profile);
  if ("excluded" in place) return { excluded: true, reason: place.excluded };

  const warnings: string[] = [];
  if (place.warning) warnings.push(place.warning);
  // Cargo de nível técnico pede o curso técnico da área: quem informou outra escolaridade pode não ter.
  const needsTechnicalCourse = education === "tecnico" && profile.education !== "tecnico";
  if (needsTechnicalCourse) warnings.push("Exige curso técnico na área: confira se você tem");
  let salaryScore = 0.5;
  let salaryReason: string | null = null;
  if (notice.salaryCents !== null) {
    if (profile.minSalaryCents !== null && notice.salaryCents < profile.minSalaryCents) {
      salaryScore = 0;
      warnings.push(`Salário de ${formatCurrencyCompact(notice.salaryCents)}: abaixo do seu mínimo`);
    } else {
      salaryScore = 1;
      salaryReason = profile.minSalaryCents !== null ? "Salário acima do mínimo" : formatCurrencyCompact(notice.salaryCents);
    }
  }

  const preferredBoard =
    notice.examBoard !== null && profile.examBoards.some((board) => fold(board).trim() === fold(notice.examBoard!));
  const boardScore = profile.examBoards.length === 0 ? 0.5 : preferredBoard ? 1 : 0;

  if (registrationEnd) {
    const left = daysUntil(registrationEnd, today);
    if (left <= 7) warnings.push(left === 0 ? "Inscrições terminam hoje" : `Inscrições terminam em ${formatDayCount(left)}`);
  }

  const educationText = education === "superior" ? "Nível superior" : education === "tecnico" ? "Nível técnico" : education === "medio" ? "Nível médio" : education === "fundamental" ? "Nível fundamental" : null;
  const reasons = [
    role.role.title.length <= 70 ? role.role.title : `${role.role.title.slice(0, 67)}…`,
    educationText,
    place.reason,
    salaryReason,
    preferredBoard && `Banca preferida: ${notice.examBoard}`,
  ].filter((reason): reason is string => typeof reason === "string" && reason !== "");

  const earned =
    WEIGHTS.role * role.fraction +
    WEIGHTS.education * (needsTechnicalCourse ? 0.5 : education ? 1 : 0.7) +
    WEIGHTS.place * place.score +
    WEIGHTS.salary * salaryScore +
    WEIGHTS.board * boardScore;
  const score = Math.max(0, Math.min(100, Math.round(earned)));
  return { excluded: false, score, role: role.role.title, reasons, warnings };
}
