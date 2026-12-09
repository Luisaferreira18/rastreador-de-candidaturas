/**
 * Requisitos de estágio que dependem de quando a pessoa se forma e de em que
 * período está. Lidos da descrição (sem acento e em minúsculas), conferidos
 * contra 230 estágios reais da Gupy (dez/2026):
 * - tempo mínimo: "disponibilidade para estagiar por pelo menos 12 meses",
 *   "previsão de formação de, no mínimo, 12 meses";
 * - formatura com mês: "previsão de conclusão a partir de 06/2028",
 *   "entre janeiro/2028 e janeiro/2029", "entre o 2º semestre de 2027 e o
 *   1º semestre de 2029" (só o ano fica com a regra de formação);
 * - período: "a partir do 3º período", "cursando do 4º ao 7º semestre".
 * Na dúvida (mês de formatura desconhecido), a vaga fica, com aviso.
 */

import type { JobType } from "@/lib/options";
import type { ResumeEducation } from "./types";

export type MonthDate = { year: number; month: number };

export type InternshipRequirements = {
  /** Meses que a pessoa precisa ficar no estágio antes de se formar. */
  minMonths: number | null;
  /** O tempo mínimo é só desejável. */
  minMonthsSoft: boolean;
  /** Formatura pedida, com mês (o ano sozinho é da regra de formação). */
  graduationFrom: MonthDate | null;
  graduationTo: MonthDate | null;
  minPeriod: number | null;
  maxPeriod: number | null;
};

const WORD_NUMBERS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, seis: 6, doze: 12 };
const NUMBER = "(\\d{1,2}|um|uma|dois|duas|tres|seis|doze)";
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MONTH_NAME = "(jan(?:eiro)?|fev(?:ereiro)?|mar(?:co)?|abr(?:il)?|mai(?:o)?|jun(?:ho)?|jul(?:ho)?|ago(?:sto)?|set(?:embro)?|out(?:ubro)?|nov(?:embro)?|dez(?:embro)?)";
const SOFT = /desejav|preferenc|diferencia|ideal|sera um plus/;
const ORDINAL = "\\s*[oº°ª]?";

function toNumber(value: string): number {
  return WORD_NUMBERS[value] ?? Number(value);
}

function toMonths(amount: string, unit: string): number {
  return unit.startsWith("ano") ? toNumber(amount) * 12 : toNumber(amount);
}

/** A frase até o ponto ou ponto e vírgula anterior: "desejável" vale só nela. */
function sentenceBefore(text: string, index: number): string {
  const before = text.slice(Math.max(0, index - 80), index);
  return before.slice(Math.max(before.lastIndexOf("."), before.lastIndexOf(";")) + 1);
}

const MIN_DURATION = [
  // "disponibilidade para estagiar por pelo menos 12 meses", "estagiar pelo período de 12 meses", "por 1 ou 2 anos"
  new RegExp(
    `estagiar(?: por| pelo periodo de| durante)?,?(?: (?:pelo menos|no minimo|ao menos|minimo de|um periodo minimo de))?,? ${NUMBER}(?: (?:ou|a) ${NUMBER})? (meses|mes|anos?)\\b`,
    "g",
  ),
  // "previsão de formação de, no mínimo, 12 meses"
  new RegExp(`previsao de (?:formacao|formatura|conclusao) de,? (?:no minimo|pelo menos|ao menos),? ${NUMBER}() (meses|anos?)\\b`, "g"),
  // "no mínimo 1 ano para a formatura", "faltando pelo menos 12 meses para concluir"
  new RegExp(
    `(?:no minimo|pelo menos|ao menos|minimo de|faltando|restando)(?: ainda)? ${NUMBER}() (meses|anos?) (?:para|ate|antes d[aoe]) (?:a |o )?(?:formatura|conclusao|concluir|se formar|termino)`,
    "g",
  ),
  // Editais do MPMG: "estar apto a cumprir pelo menos 6 (seis) meses de atividades de estágio"
  new RegExp(`(?:no minimo|pelo menos|ao menos|minimo de),? ${NUMBER}() (meses|anos?) de (?:atividades? de )?estagio\\b`, "g"),
];

function minDuration(text: string): { months: number; soft: boolean } | null {
  let found: { months: number; soft: boolean } | null = null;
  for (const pattern of MIN_DURATION) {
    for (const match of text.matchAll(pattern)) {
      // Grupos: 1 = quantidade, 2 = a segunda de "1 ou 2 anos" (vale a primeira), 3 = unidade.
      const months = toMonths(match[1], match[3]);
      if (months < 3 || months > 36) continue;
      const soft = SOFT.test(sentenceBefore(text, match.index));
      // Vale a exigência mais forte; a desejável só se não houver outra.
      if (!found || (found.soft && !soft) || (found.soft === soft && months > found.months)) found = { months, soft };
    }
  }
  return found;
}

/**
 * "06/2028", "jan/2028", "janeiro de 2028", "dezembro/2027", "2º semestre de 2027".
 * O número do mês não pode vir grudado em outro: "Lei nº 14.811/2024" não é data.
 */
const DATE = new RegExp(
  `(?:(?<![\\d.,])(0?[1-9]|1[0-2])\\s*\\/\\s*|\\b${MONTH_NAME}\\s*(?:\\/|de|\\.)?\\s*|([12])${ORDINAL}\\s*semestre\\s*(?:de|\\/)?\\s*)(20[2-4]\\d)(?!\\d)`,
  "g",
);
/** "Conclusão" sozinha não serve: "certidão de conclusão da escolaridade" fala do passado. */
const GRADUATION_PHRASE =
  /formatura|previsao de (?:formacao|conclusao|termino)|conclusao (?:do curso|da graduacao|prevista)|formacao prevista|termino (?:do curso|da graduacao|previsto)/g;

function dateOf(match: RegExpMatchArray, edge: "inicio" | "fim"): MonthDate {
  const year = Number(match[4]);
  if (match[1]) return { year, month: Number(match[1]) };
  if (match[2]) return { year, month: MONTHS.indexOf(match[2].slice(0, 3)) + 1 };
  // Semestre: o 1º vai de janeiro a junho, o 2º de julho a dezembro.
  const first = match[3] === "1";
  return { year, month: edge === "inicio" ? (first ? 1 : 7) : first ? 6 : 12 };
}

function graduationMonths(text: string): { from: MonthDate | null; to: MonthDate | null } {
  for (const phrase of text.matchAll(GRADUATION_PHRASE)) {
    const start = phrase.index + phrase[0].length;
    const sentence = text.slice(start, start + 90).split(/;|\.(?!\d)/)[0];
    const dates = [...sentence.matchAll(DATE)];
    if (dates.length === 0) continue;
    if (dates.length > 1) return { from: dateOf(dates[0], "inicio"), to: dateOf(dates[dates.length - 1], "fim") };
    const opensAfter = /a partir|apos|depois de|posterior/.test(sentence.slice(0, dates[0].index));
    const closes = /(?:^|[^a-z])ate(?:[^a-z]|$)/.test(sentence.slice(0, dates[0].index));
    if (opensAfter) return { from: dateOf(dates[0], "inicio"), to: null };
    if (closes) return { from: null, to: dateOf(dates[0], "fim") };
    return { from: dateOf(dates[0], "inicio"), to: dateOf(dates[0], "fim") };
  }
  return { from: null, to: null };
}

const PERIOD_UNIT = "(?:periodo|semestre)";
const PERIOD_RANGE = new RegExp(`(?:do|entre o) (\\d{1,2})${ORDINAL} (?:ao|e o|a o) (\\d{1,2})${ORDINAL} ${PERIOD_UNIT}`);
const PERIOD_MIN = [
  new RegExp(`a partir d[oa] (\\d{1,2})${ORDINAL} ?${PERIOD_UNIT}`),
  new RegExp(`(\\d{1,2})${ORDINAL} ${PERIOD_UNIT} (?:em diante|ou mais|ou superior|ou acima)`),
  new RegExp(`(?:no minimo|pelo menos|minimo de) (?:no |o )?(\\d{1,2})${ORDINAL} ${PERIOD_UNIT}`),
];
const PERIOD_MAX = new RegExp(`ate o (\\d{1,2})${ORDINAL} ${PERIOD_UNIT}`);

function periods(text: string): { min: number | null; max: number | null } {
  const range = PERIOD_RANGE.exec(text);
  if (range) return { min: Number(range[1]), max: Number(range[2]) };
  const min = PERIOD_MIN.map((pattern) => pattern.exec(text)?.[1]).find(Boolean);
  const max = PERIOD_MAX.exec(text)?.[1];
  return { min: min ? Number(min) : null, max: max ? Number(max) : null };
}

/** O que o estágio pede sobre formatura e período. */
export function internshipRequirements(foldedText: string): InternshipRequirements {
  // Espaço inquebrável (&nbsp;) é comum nas descrições, entre "no mínimo," e "12 meses".
  // E editais repetem o número por extenso: "a partir do 5º (quinto) período", "6 (seis) meses".
  const text = foldedText.replace(/\s+/g, " ").replace(/(\d\s?[oº°ª]?) \([a-z ]{2,20}\)/g, "$1");
  const duration = minDuration(text);
  const window = graduationMonths(text);
  const period = periods(text);
  return {
    minMonths: duration?.months ?? null,
    minMonthsSoft: duration?.soft ?? false,
    graduationFrom: window.from,
    graduationTo: window.to,
    minPeriod: period.min,
    maxPeriod: period.max,
  };
}

export function monthLabel({ year, month }: MonthDate): string {
  return `${MONTHS[month - 1]}/${year}`;
}

function index({ year, month }: MonthDate): number {
  return year * 12 + (month - 1);
}

export type InternshipFit = { excluded: string | null; warnings: string[] };
const FITS: InternshipFit = { excluded: null, warnings: [] };

/**
 * Compara com a formação do currículo. Só para estágio e para quem está
 * cursando; sem ano de formatura, só o período conta.
 */
export function internshipFit(
  foldedJobText: string,
  jobType: JobType | null,
  education: ResumeEducation | null,
  today: string,
): InternshipFit {
  if (jobType !== "estagio" || !education || education.status === "concluido") return FITS;
  const wanted = internshipRequirements(foldedJobText);
  const warnings: string[] = [];
  const { graduationYear: year, graduationMonth: month, currentPeriod } = education;

  if (currentPeriod !== null) {
    if (wanted.minPeriod !== null && currentPeriod < wanted.minPeriod) {
      return { ...FITS, excluded: `Pede a partir do ${wanted.minPeriod}º período: você está no ${currentPeriod}º` };
    }
    if (wanted.maxPeriod !== null && currentPeriod > wanted.maxPeriod) {
      return { ...FITS, excluded: `Pede até o ${wanted.maxPeriod}º período: você está no ${currentPeriod}º` };
    }
  }
  if (year === null) return FITS;

  const now = { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) };
  // Sem o mês, a formatura pode ser em qualquer mês do ano.
  const earliest = { year, month: month ?? 1 };
  const latest = { year, month: month ?? 12 };
  const yours = month ? monthLabel(earliest) : String(year);

  if (wanted.minMonths !== null) {
    const most = index(latest) - index(now);
    const least = index(earliest) - index(now);
    const need = wanted.minMonths;
    const label = need % 12 === 0 && need >= 12 ? `${need / 12} ${need === 12 ? "ano" : "anos"}` : `${need} meses`;
    if (most < need) {
      const message = `Pede ${label} de estágio antes da formatura: a sua é em ${yours}`;
      if (wanted.minMonthsSoft) warnings.push(`${message} (desejável)`);
      else return { ...FITS, excluded: message };
    } else if (least < need) {
      warnings.push(`Pede ${label} de estágio antes da formatura: informe o mês da sua em "Corrigir" para conferir`);
    }
  }

  if (month !== null) {
    const graduation = index(earliest);
    if (wanted.graduationFrom && graduation < index(wanted.graduationFrom)) {
      return { ...FITS, excluded: `Pede formatura a partir de ${monthLabel(wanted.graduationFrom)}, e a sua é em ${yours}` };
    }
    if (wanted.graduationTo && graduation > index(wanted.graduationTo)) {
      return { ...FITS, excluded: `Pede formatura até ${monthLabel(wanted.graduationTo)}, e a sua é em ${yours}` };
    }
  }
  return { excluded: null, warnings };
}
