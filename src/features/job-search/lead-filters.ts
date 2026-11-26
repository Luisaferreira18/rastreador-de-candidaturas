import type { WorkModel } from "@/lib/options";
import type { JobLead } from "./lead";
import { fold } from "./text";

/** Busca, filtros e ordem da lista de vagas sugeridas. */
export type LeadFilters = {
  text: string;
  minScore: number;
  workModel: WorkModel | "todos";
  sort: "nota" | "recentes" | "prazo";
};

export const DEFAULT_LEAD_FILTERS: LeadFilters = { text: "", minScore: 0, workModel: "todos", sort: "nota" };

/** Aplica busca, filtros e ordem a uma lista de vagas, sem mexer na original. */
export function filterLeads(leads: readonly JobLead[], filters: LeadFilters): JobLead[] {
  const words = fold(filters.text).split(/\s+/).filter(Boolean);
  const kept = leads.filter((lead) => {
    if (lead.score < filters.minScore) return false;
    if (filters.workModel !== "todos" && lead.work_model !== filters.workModel) return false;
    if (words.length === 0) return true;
    const haystack = fold(`${lead.title} ${lead.company} ${lead.location ?? ""}`);
    return words.every((word) => haystack.includes(word));
  });
  const byScore = (a: JobLead, b: JobLead) => b.score - a.score;
  const sorters: Record<LeadFilters["sort"], (a: JobLead, b: JobLead) => number> = {
    nota: byScore,
    recentes: (a, b) => (b.published_at ?? b.found_at).localeCompare(a.published_at ?? a.found_at) || byScore(a, b),
    // Sem prazo vai para o fim.
    prazo: (a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") || byScore(a, b),
  };
  return kept.sort(sorters[filters.sort]);
}
