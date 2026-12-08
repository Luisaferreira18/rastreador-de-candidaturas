"use client";

import { Archive, BriefcaseBusiness, CalendarX2, Radar, Search, SearchX } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { verifyLeads } from "../actions";
import type { JobLead } from "../lead";
import { DEFAULT_LEAD_FILTERS, filterLeads, type LeadFilters } from "../lead-filters";
import { LeadCard } from "./lead-card";
import { SearchNowButton } from "./search-controls";

const SCORE_OPTIONS = [
  { value: "0", label: "Qualquer nota" },
  { value: "80", label: "Nota 80+" },
  { value: "90", label: "Nota 90+" },
];

const WORK_MODEL_OPTIONS: { value: LeadFilters["workModel"]; label: string }[] = [
  { value: "todos", label: "Qualquer modelo" },
  { value: "remoto", label: "Remoto" },
  { value: "hibrido", label: "Híbrido" },
  { value: "presencial", label: "Presencial" },
];

const SORT_OPTIONS: { value: LeadFilters["sort"]; label: string }[] = [
  { value: "nota", label: "Maior nota" },
  { value: "recentes", label: "Mais recentes" },
  { value: "prazo", label: "Prazo mais perto" },
];

function Count({ value }: { value: number }) {
  return <span className="ml-1 rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">{value}</span>;
}

/**
 * Abas Novas / Adicionadas / Descartadas / Encerradas, com busca e filtros que
 * valem para todas. Ao abrir, confere se alguma vaga nova fechou.
 */
export function LeadsView({
  leads,
  today,
}: {
  leads: { nova: JobLead[]; adicionada: JobLead[]; descartada: JobLead[]; encerrada: JobLead[] };
  today: string;
}) {
  const router = useRouter();
  const [filters, setFilters] = useState<LeadFilters>(DEFAULT_LEAD_FILTERS);
  const filtered = useMemo(
    () => ({
      nova: filterLeads(leads.nova, filters),
      adicionada: filterLeads(leads.adicionada, filters),
      descartada: filterLeads(leads.descartada, filters),
      encerrada: filterLeads(leads.encerrada, filters),
    }),
    [leads, filters],
  );

  useEffect(() => {
    // A conferência só olha vagas não vistas hoje: abrir a página de novo não repete o trabalho.
    let active = true;
    void verifyLeads().then((result) => {
      if (active && result.ok && result.data.closed > 0) router.refresh();
    });
    return () => {
      active = false;
    };
  }, [router]);
  const isFiltering = filters.text.trim() !== "" || filters.minScore > 0 || filters.workModel !== "todos";
  const update = (patch: Partial<LeadFilters>) => setFilters((current) => ({ ...current, ...patch }));

  const noMatch = (
    <EmptyState
      icon={SearchX}
      title="Nenhuma vaga com esses filtros"
      description="Tente outra palavra ou afrouxe os filtros."
      compact
    >
      <Button size="sm" variant="outline" onClick={() => setFilters(DEFAULT_LEAD_FILTERS)}>
        Limpar filtros
      </Button>
    </EmptyState>
  );

  return (
    <Tabs defaultValue="nova" className="gap-4">
      <div className="space-y-3">
        <TabsList>
          <TabsTrigger value="nova">
            Novas <Count value={filtered.nova.length} />
          </TabsTrigger>
          <TabsTrigger value="adicionada">
            Adicionadas <Count value={filtered.adicionada.length} />
          </TabsTrigger>
          <TabsTrigger value="descartada">
            Descartadas <Count value={filtered.descartada.length} />
          </TabsTrigger>
          {leads.encerrada.length > 0 && (
            <TabsTrigger value="encerrada">
              Encerradas <Count value={filtered.encerrada.length} />
            </TabsTrigger>
          )}
        </TabsList>

        <div className="flex flex-wrap items-center gap-2" role="search" aria-label="Filtrar vagas">
          <div className="relative w-full sm:w-auto sm:flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={filters.text}
              onChange={(event) => update({ text: event.target.value })}
              placeholder="Cargo, empresa ou cidade"
              aria-label="Buscar nas vagas"
              className="h-8 pl-8"
            />
          </div>
          <FilterSelect
            label="Nota mínima"
            value={String(filters.minScore)}
            onChange={(value) => update({ minScore: Number(value) })}
            options={SCORE_OPTIONS}
          />
          <FilterSelect
            label="Modelo de trabalho"
            value={filters.workModel}
            onChange={(value) => update({ workModel: value as LeadFilters["workModel"] })}
            options={WORK_MODEL_OPTIONS}
          />
          <FilterSelect
            label="Ordenar por"
            value={filters.sort}
            onChange={(value) => update({ sort: value as LeadFilters["sort"] })}
            options={SORT_OPTIONS}
          />
        </div>
      </div>

      <TabsContent value="nova" className="space-y-3">
        {filtered.nova.length > 0 ? (
          filtered.nova.map((lead) => <LeadCard key={lead.id} lead={lead} today={today} />)
        ) : isFiltering && leads.nova.length > 0 ? (
          noMatch
        ) : (
          <EmptyState
            icon={Radar}
            title="Nenhuma vaga nova por enquanto"
            description="A busca roda todo dia. Se quiser mais opções, inclua outros cargos ou aceite mais modelos de trabalho no perfil."
            compact
          >
            <SearchNowButton />
            <Button size="sm" variant="ghost" asChild>
              <Link href="/vagas/perfil">Ajustar perfil</Link>
            </Button>
          </EmptyState>
        )}
      </TabsContent>

      <TabsContent value="adicionada" className="space-y-3">
        {filtered.adicionada.length > 0 ? (
          filtered.adicionada.map((lead) => <LeadCard key={lead.id} lead={lead} today={today} />)
        ) : isFiltering && leads.adicionada.length > 0 ? (
          noMatch
        ) : (
          <EmptyState
            icon={BriefcaseBusiness}
            title="Nenhuma vaga adicionada ainda"
            description='Use "Adicionar ao quadro" numa vaga nova: ela entra em "Quero me candidatar".'
            compact
          />
        )}
      </TabsContent>

      <TabsContent value="descartada" className="space-y-3">
        {filtered.descartada.length > 0 ? (
          filtered.descartada.map((lead) => <LeadCard key={lead.id} lead={lead} today={today} />)
        ) : isFiltering && leads.descartada.length > 0 ? (
          noMatch
        ) : (
          <EmptyState
            icon={Archive}
            title="Nada descartado"
            description="Vagas descartadas ficam aqui e não voltam nas próximas buscas."
            compact
          />
        )}
      </TabsContent>

      <TabsContent value="encerrada" className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Vagas sugeridas que fecharam depois: o prazo passou ou a vaga saiu do ar. Elas não contam como novas.
        </p>
        {filtered.encerrada.length > 0 ? (
          filtered.encerrada.map((lead) => <LeadCard key={lead.id} lead={lead} today={today} />)
        ) : isFiltering && leads.encerrada.length > 0 ? (
          noMatch
        ) : (
          <EmptyState icon={CalendarX2} title="Nenhuma vaga encerrada" description="Todas as vagas novas ainda estão abertas." compact />
        )}
      </TabsContent>
    </Tabs>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger size="sm" aria-label={label} className="w-[calc(50%-0.25rem)] sm:w-auto">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
