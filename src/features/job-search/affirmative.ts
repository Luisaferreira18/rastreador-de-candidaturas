/**
 * Vagas afirmativas: abertas só para um grupo ("Vaga afirmativa para pessoas
 * negras", "Exclusiva para PcD"). A pessoa diz no perfil de quais grupos faz
 * parte; sem essa informação, a vaga fica com um aviso.
 *
 * Só conta o que diz que a vaga é do grupo: "Vaga também para PcD", "ações
 * afirmativas" da empresa e "todas as vagas são elegíveis para..." não fecham
 * a vaga para ninguém.
 */

export const AFFIRMATIVE_GROUPS = [
  { value: "pcd", label: "Pessoas com deficiência" },
  { value: "negras", label: "Pessoas negras" },
  { value: "mulheres", label: "Mulheres" },
  { value: "indigenas", label: "Pessoas indígenas" },
  { value: "lgbtqia", label: "Pessoas LGBTQIA+" },
  { value: "50mais", label: "Pessoas com 50 anos ou mais" },
] as const;

export type AffirmativeGroup = (typeof AFFIRMATIVE_GROUPS)[number]["value"];
export const AFFIRMATIVE_GROUP_VALUES = AFFIRMATIVE_GROUPS.map((group) => group.value) as [AffirmativeGroup, ...AffirmativeGroup[]];

export function isAffirmativeGroup(value: string): value is AffirmativeGroup {
  return (AFFIRMATIVE_GROUP_VALUES as readonly string[]).includes(value);
}

/** Os grupos de que se fala logo depois de "afirmativa para", sobre texto sem acentos. */
const GROUP_TERMS: readonly [AffirmativeGroup, RegExp][] = [
  ["pcd", /\bpcd|pessoas? com deficiencia|\bdeficientes?\b|people with disabilit/],
  ["negras", /\bnegr[oa]s?\b|\bpret[oa]s?\b|\bpard[oa]s?\b|\bblack\b/],
  ["mulheres", /\bmulher(?:es)?\b|\bwomen\b/],
  ["indigenas", /\bindigenas?\b/],
  ["lgbtqia", /\blgbt|\btrans(?:genero)?s?\b/],
  ["50mais", /\b50 ?\+|\b50 anos|\b50 ou mais|\bmaiores de 50/],
];

/** "Afirmativa", "exclusiva", "destinada"... e o trecho logo depois. */
const EXCLUSIVE = /(?:afirmativ[oa]s?|exclusiv[oa]s?|exclusivamente|destinad[oa]s?|reservad[oa]s?)\b([^.;|\n]{0,60})/g;
/** Na descrição, só vale quando fala da vaga: "ações afirmativas" é da empresa. */
const ABOUT_THE_JOB = /(?:vagas?|edicao|oportunidades?|processo(?: seletivo)?|programa|posicao|selecao|turma)[^.;]{0,25}$/;
/** "Todas as nossas vagas também são destinadas a...": aberta a todos. */
const INCLUSIVE = /\btodas?\b|\btambem\b|\bnossas? (?:vagas|oportunidades)/;
const NEGATED = /\bnao (?:e |sao |eh )?(?:uma |um )?(?:vagas? )?(?:100% )?$/;

function groupsIn(text: string, requireJobContext: boolean): AffirmativeGroup[] {
  const found = new Set<AffirmativeGroup>();
  for (const match of text.matchAll(EXCLUSIVE)) {
    const before = text.slice(Math.max(0, match.index - 40), match.index);
    if (NEGATED.test(before) || INCLUSIVE.test(before)) continue;
    if (requireJobContext && !ABOUT_THE_JOB.test(before)) continue;
    for (const [group, pattern] of GROUP_TERMS) if (pattern.test(match[1])) found.add(group);
  }
  return [...found];
}

/** Grupos para os quais a vaga é exclusiva (vazio: aberta a todos). Textos já sem acentos. */
export function affirmativeGroups(foldedTitle: string, foldedText: string): AffirmativeGroup[] {
  const fromTitle = groupsIn(foldedTitle, false);
  if (fromTitle.length > 0) return fromTitle;
  return groupsIn(foldedText, true);
}

function groupsLabel(groups: readonly AffirmativeGroup[]): string {
  const labels = groups.map((value) => {
    const label = AFFIRMATIVE_GROUPS.find((group) => group.value === value)!.label;
    return value === "mulheres" ? label.toLowerCase() : label.charAt(0).toLowerCase() + label.slice(1);
  });
  return labels.length <= 1 ? labels.join("") : `${labels.slice(0, -1).join(", ")} ou ${labels[labels.length - 1]}`;
}

/**
 * `own`: os grupos que a pessoa marcou no perfil, ou null se ela não informou.
 * Sai a vaga de um grupo de que ela não faz parte; sem a informação, só um aviso.
 */
export function affirmativeFit(
  foldedTitle: string,
  foldedText: string,
  own: readonly AffirmativeGroup[] | null,
): { excluded: string | null; warning: string | null } {
  const groups = affirmativeGroups(foldedTitle, foldedText);
  if (groups.length === 0) return { excluded: null, warning: null };
  const label = `Vaga afirmativa para ${groupsLabel(groups)}`;
  if (own === null) return { excluded: null, warning: `${label}: confira se você faz parte` };
  return groups.some((group) => own.includes(group)) ? { excluded: null, warning: null } : { excluded: label, warning: null };
}
