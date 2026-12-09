/**
 * Decide o que fazer com uma sugestão: achar a candidatura certa (ou criar
 * uma nova), escolher a nova etapa sem nunca andar para trás e montar a
 * tarefa. Funções puras; quem grava no banco é a Server Action.
 */

import { timestampToISODate } from "@/lib/format";
import type { Platform } from "@/lib/options";
import { looksLikePersonName } from "@/lib/person-name";
import { getStage, type StageKey } from "@/lib/stages";
import { normalize, parseSender } from "./parser";
import type { InboxKind } from "./types";

export type PlanApplication = {
  id: string;
  company: string;
  role_title: string;
  stage: StageKey;
  applied_at: string | null;
  updated_at: string;
};

export type PlanItem = {
  kind: InboxKind;
  suggested_stage: StageKey | null;
  company: string | null;
  role_title: string | null;
  platform: Platform | null;
  task_title: string | null;
  due_date: string | null;
  received_at: string;
  /** Remetente ("Nome <email>"): o domínio ajuda a achar a empresa. */
  sender?: string | null;
};

/** Escolhas feitas na tela (todas opcionais). */
export type PlanOverrides = {
  /** Id de uma candidatura existente, ou "nova" para criar uma. */
  applicationId?: string | "nova";
  stage?: StageKey | null;
  company?: string;
  roleTitle?: string;
  taskTitle?: string | null;
  dueDate?: string | null;
};

export type PlanTask = { title: string; dueDate: string | null } | null;

export type InboxPlan =
  | {
      action: "criar";
      company: string;
      roleTitle: string;
      stage: StageKey;
      platform: Platform;
      appliedAt: string | null;
      task: PlanTask;
      summary: string;
    }
  | {
      action: "atualizar";
      applicationId: string;
      company: string;
      stage: StageKey | null;
      setAppliedAt: string | null;
      task: PlanTask;
      summary: string;
    }
  /** needsChoice: falta a pessoa dizer qual é a candidatura (a sugestão fica esperando). */
  | { action: "nada"; reason: string; needsChoice?: boolean };

const LEGAL_SUFFIXES = /\b(ltda|s\/?a|sa|me|eireli|epp|inc|corp|group|grupo|brasil|brazil)\b/g;

/** "Banco Aurora S.A." → "bancoaurora" (para comparar nomes de empresa). */
export function companyKey(name: string): string {
  return normalize(name).replace(/\./g, "").replace(LEGAL_SUFFIXES, "").replace(/[^a-z0-9]/g, "");
}

/** "12778250 - Cientista de Dados | ML" → "cientista de dados | ml" (sem o código da vaga). */
function roleKey(roleTitle: string): string {
  return normalize(roleTitle).replace(/^\d{4,}\s*[-–|:]\s*/, "").trim();
}

/** Palavras que não dizem qual é o cargo: nível, tipo de vaga e ligação. */
const ROLE_FILLER = new Set(
  "de da do das dos em e para com a o of and the vaga jr junior pleno senior sr i ii iii estagio estagiario estagiaria trainee pessoa".split(" "),
);

/** "Desenvolvedor Python / Analista de dados" são dois cargos: compara cada um. */
function roleParts(roleTitle: string): Set<string>[] {
  return roleKey(roleTitle)
    .replace(/\([^)]*\)/g, " ")
    .split(/\s(?:\/|\||ou|or)\s|\s[-–]\s/)
    .map((part) => new Set(part.split(/[^a-z0-9+#]+/).filter((word) => word.length >= 2 && !ROLE_FILLER.has(word))))
    .filter((words) => words.size > 0);
}

/**
 * Quanto dois cargos se parecem, de 0 a 1. Um contido no outro vale 1
 * ("Cientista de Dados" e "Cientista de Dados | Machine Learning"); senão,
 * a proporção de palavras em comum. "Analista de dados" e "Engenheiro de
 * dados" só têm "dados": não são o mesmo cargo.
 */
export function roleSimilarity(a: string, b: string): number {
  let best = 0;
  for (const left of roleParts(a)) {
    for (const right of roleParts(b)) {
      const shared = [...left].filter((word) => right.has(word)).length;
      if (shared === 0) continue;
      if (shared === Math.min(left.size, right.size)) return 1;
      best = Math.max(best, shared / (left.size + right.size - shared));
    }
  }
  return best;
}

/** O cargo bate a partir daqui. */
const SAME_ROLE = 0.5;
const UNKNOWN_ROLE = "cargo a confirmar";

/** Partes do domínio que não dizem a empresa: "convites@fcinterview.fcamara.com.br" → "fcamara". */
const GENERIC_DOMAIN =
  /^(?:www|mail|email|e|em|mg|rh|jobs|careers|carreiras|vagas|talentos|recrutamento|convites|noreply|no-reply|notifications|hire|br|com|net|org|io|co|app|gupy|lever|greenhouse|myworkdayjobs|workday|inhire|solides|kenoby|pandape|recrutei|abler|teamtailor|smartrecruiters|eightfold|oraclecloud|taleo|successfactors)$/;

function domainKeys(senderDomain: string | null | undefined): string[] {
  return (senderDomain ?? "")
    .toLowerCase()
    .split(".")
    .filter((label) => label.length >= 4 && !GENERIC_DOMAIN.test(label))
    .map((label) => label.replace(/[^a-z0-9]/g, ""));
}

function sameCompany(application: PlanApplication, keys: readonly string[]): boolean {
  const other = companyKey(application.company);
  return keys.some(
    (key) => other === key || (Math.min(other.length, key.length) >= 4 && (other.includes(key) || key.includes(other))),
  );
}

export type ApplicationMatch = {
  application: PlanApplication | null;
  /** A empresa tem candidaturas, mas nenhuma com esse cargo: melhor perguntar que chutar. */
  ambiguous: PlanApplication[] | null;
};

/**
 * Sem empresa reconhecida (plataformas como a DigAI escrevem em nome da vaga),
 * vale o cargo: só se uma única candidatura em andamento tiver esse cargo.
 */
function matchByRole(roleTitle: string | null, applications: readonly PlanApplication[]): PlanApplication | null {
  const role = roleTitle ? roleKey(roleTitle) : "";
  if (role.length < 8) return null;
  const candidates = applications.filter((application) => {
    if (getStage(application.stage).kind === "final") return false;
    const other = roleKey(application.role_title);
    return other.length >= 8 && (other.includes(role) || role.includes(other));
  });
  return candidates.length === 1 ? candidates[0] : null;
}

/**
 * Acha a candidatura da mensagem pela empresa (nome ou domínio do remetente) e
 * pelo cargo. Com mais de uma possível e o cargo não batendo com nenhuma, não
 * escolhe: devolve as possíveis em `ambiguous`.
 */
export function findApplication(
  company: string | null,
  roleTitle: string | null,
  applications: readonly PlanApplication[],
  senderDomain: string | null = null,
): ApplicationMatch {
  const nameKey = company ? companyKey(company) : "";
  const keys = [...(nameKey.length >= 3 ? [nameKey] : []), ...domainKeys(senderDomain)];
  const candidates = keys.length > 0 ? applications.filter((application) => sameCompany(application, keys)) : [];
  if (candidates.length === 0) return { application: matchByRole(roleTitle, applications), ambiguous: null };

  const active = (application: PlanApplication) => getStage(application.stage).kind !== "final";
  const newest = (list: PlanApplication[]) =>
    [...list].sort((a, b) => Number(active(b)) - Number(active(a)) || b.updated_at.localeCompare(a.updated_at))[0];

  const known = candidates.filter((application) => normalize(application.role_title) !== UNKNOWN_ROLE);
  if (roleTitle && known.length > 0) {
    const scored = known.map((application) => ({ application, similarity: roleSimilarity(roleTitle, application.role_title) }));
    const best = Math.max(...scored.map((entry) => entry.similarity));
    if (best >= SAME_ROLE) return { application: newest(scored.filter((entry) => entry.similarity === best).map((entry) => entry.application)), ambiguous: null };
    // Cargo diferente de todos: pode ser outra vaga da mesma empresa.
    return { application: null, ambiguous: candidates };
  }

  // Sem cargo para comparar: só decide se as em andamento são da mesma vaga.
  const open = candidates.filter(active);
  const distinctRoles = new Set(open.map((application) => roleKey(application.role_title)));
  if (open.length > 1 && distinctRoles.size > 1) return { application: null, ambiguous: open };
  return { application: newest(candidates), ambiguous: null };
}

/** A candidatura da mensagem, ou null se não houver (ou se for preciso escolher). */
export function matchApplication(
  company: string | null,
  roleTitle: string | null,
  applications: readonly PlanApplication[],
  senderDomain: string | null = null,
): PlanApplication | null {
  return findApplication(company, roleTitle, applications, senderDomain).application;
}

/**
 * Nova etapa, ou null se não deve mudar. Nunca anda para trás (um e-mail de
 * confirmação atrasado não tira a vaga da entrevista) e não mexe em vagas já
 * encerradas. Reprovação vale de qualquer etapa em andamento.
 */
export function decideStage(current: StageKey, target: StageKey | null): StageKey | null {
  if (!target || target === current) return null;
  if (getStage(current).kind === "final") return null;
  if (target === "reprovada" || target === "desisti") return target;
  const from = getStage(current).funnelOrder ?? 0;
  const to = getStage(target).funnelOrder ?? 0;
  return to > from ? target : null;
}

function buildTask(item: PlanItem, overrides: PlanOverrides): PlanTask {
  const title = overrides.taskTitle !== undefined ? overrides.taskTitle : item.task_title;
  if (!title?.trim()) return null;
  const dueDate = overrides.dueDate !== undefined ? overrides.dueDate : item.due_date;
  return { title: title.trim().slice(0, 200), dueDate: dueDate || null };
}

export function planInboxItem(
  item: PlanItem,
  applications: readonly PlanApplication[],
  overrides: PlanOverrides = {},
): InboxPlan {
  const receivedOn = timestampToISODate(item.received_at);
  const task = buildTask(item, overrides);
  const target = overrides.stage !== undefined ? overrides.stage : item.suggested_stage;

  const found: ApplicationMatch =
    overrides.applicationId === "nova"
      ? { application: null, ambiguous: null }
      : overrides.applicationId
        ? { application: applications.find((application) => application.id === overrides.applicationId) ?? null, ambiguous: null }
        : findApplication(
            overrides.company ?? item.company,
            overrides.roleTitle ?? item.role_title,
            applications,
            parseSender(item.sender).domain,
          );
  const existing = found.application;

  // Confirmação de inscrição com cargo diferente das candidaturas da empresa: é uma inscrição nova.
  const newApplication = item.kind === "confirmacao" && Boolean(overrides.roleTitle ?? item.role_title);
  if (!existing && found.ambiguous && !newApplication) {
    const name = found.ambiguous[0].company;
    const role = overrides.roleTitle ?? item.role_title;
    return {
      action: "nada",
      reason: `${name} tem ${found.ambiguous.length === 1 ? "uma candidatura" : `${found.ambiguous.length} candidaturas`}, mas nenhuma com o cargo ${role ? `"${role}"` : "da mensagem"}. Escolha a candidatura ou crie uma nova.`,
      needsChoice: true,
    };
  }

  if (existing) {
    const stage = decideStage(existing.stage, target ?? null);
    const reachedSent =
      (stage && ((getStage(stage).funnelOrder ?? 0) >= 1 || stage === "reprovada")) || item.kind === "confirmacao";
    const setAppliedAt = !existing.applied_at && reachedSent ? receivedOn : null;

    if (!stage && !setAppliedAt && !task) {
      return {
        action: "nada",
        reason: target
          ? `${existing.company} já está em ${getStage(existing.stage).label}.`
          : `Nada a mudar em ${existing.company}.`,
      };
    }
    const summary = stage
      ? `${existing.company} → ${getStage(stage).label}`
      : task
        ? `${existing.company}: novo próximo passo`
        : `${existing.company}: data da candidatura registrada`;
    return { action: "atualizar", applicationId: existing.id, company: existing.company, stage, setAppliedAt, task, summary };
  }

  const company = (overrides.company ?? item.company)?.trim();
  if (!company) {
    return { action: "nada", reason: "Não deu para saber a empresa. Escolha a candidatura ou informe a empresa.", needsChoice: true };
  }
  // "Renê Guimarães adicionada em Candidatura enviada": nome de pessoa só vira empresa se você digitar.
  if (overrides.company === undefined && looksLikePersonName(company)) {
    return {
      action: "nada",
      reason: `"${company}" parece nome de pessoa. Escolha a candidatura ou informe a empresa.`,
      needsChoice: true,
    };
  }

  const stage = target ?? "enviada";
  const sent = (getStage(stage).funnelOrder ?? 0) >= 1 || stage === "reprovada";
  return {
    action: "criar",
    company: company.slice(0, 120),
    roleTitle: ((overrides.roleTitle ?? item.role_title)?.trim() || "Cargo a confirmar").slice(0, 160),
    stage,
    platform: item.platform ?? "outra",
    appliedAt: sent ? receivedOn : null,
    task,
    summary: `${company} adicionada em ${getStage(stage).label}`,
  };
}
