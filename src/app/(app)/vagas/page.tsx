import { BriefcaseBusiness, Pencil, Radar, SlidersHorizontal } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { LeadsView } from "@/features/job-search/components/leads-view";
import { SearchNowButton, SearchStatus } from "@/features/job-search/components/search-controls";
import { requireUser } from "@/features/auth/session";
import { getJobSearchData } from "@/features/job-search/queries";
import { getResume } from "@/features/resume/queries";
import { formatCurrency, todayISO } from "@/lib/format";
import { jobTypeLabel, workModelLabel } from "@/lib/options";
import type { Tables } from "@/types/database";

export const metadata: Metadata = { title: "Vagas sugeridas" };

export default function JobLeadsPage() {
  return (
    <div className="w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <PageHeader
        title="Vagas sugeridas"
        description="Vagas abertas que combinam com o seu perfil, buscadas todo dia na Gupy e nas páginas de carreira de empresas."
      />
      <Suspense fallback={<LeadsSkeleton />}>
        <LeadsContent />
      </Suspense>
    </div>
  );
}

function profileSummary(profile: Tables<"job_profiles">): string {
  const place = [profile.city, profile.state].filter(Boolean).join(", ");
  return [
    profile.roles.join(", "),
    profile.job_types.map(jobTypeLabel).join(", "),
    profile.work_models.map(workModelLabel).join(", ") + (place ? ` · ${place}` : ""),
    profile.min_salary_cents ? `a partir de ${formatCurrency(profile.min_salary_cents)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

async function LeadsContent() {
  const [user, { profile, stats, leads }, resume] = await Promise.all([requireUser(), getJobSearchData(), getResume()]);

  if (!profile) {
    return (
      <EmptyState
        icon={Radar}
        title="Monte seu perfil de busca"
        description="Conte que vagas você procura (cargo, cidade, modelo e tipo de vaga). Todo dia o app busca vagas abertas e mostra as mais compatíveis, com o motivo de cada nota."
      >
        <Button asChild>
          <Link href="/vagas/perfil">Montar perfil</Link>
        </Button>
      </EmptyState>
    );
  }

  return (
    <div className="space-y-6">
      <Card className="gap-3 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium text-muted-foreground uppercase">Seu perfil</p>
            <p className="text-sm">{profileSummary(profile)}</p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button size="sm" variant="ghost" asChild>
              <Link href="/vagas/perfil">
                <SlidersHorizontal /> Editar perfil
              </Link>
            </Button>
            <SearchNowButton />
          </div>
        </div>
        <SearchStatus stats={stats} autoSearch={profile.auto_search} />
      </Card>

      {/* Sem o total, as vagas que pedem anos de experiência só ganham aviso: vale corrigir. */}
      {resume && resume.experience_months === null && !user.isDemo && (
        <div
          role="note"
          className="flex flex-col gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="flex gap-2.5">
            <BriefcaseBusiness className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
            <span>
              <span className="font-medium">Não conseguimos somar a sua experiência do currículo.</span>{" "}
              <span className="text-muted-foreground">
                Sem ela, vagas que pedem anos de experiência aparecem só com aviso. Informe o total em meses (estágios
                contam).
              </span>
            </span>
          </p>
          <Button size="sm" variant="outline" asChild className="shrink-0">
            <Link href="/vagas/perfil?corrigir=formacao#curriculo">
              <Pencil /> Corrigir
            </Link>
          </Button>
        </div>
      )}

      <LeadsView leads={leads} today={todayISO()} />
    </div>
  );
}

function LeadsSkeleton() {
  return (
    <div className="space-y-4" aria-busy aria-label="Carregando as vagas sugeridas">
      <Skeleton className="h-28 rounded-xl" />
      <Skeleton className="h-8 w-72" />
      <Skeleton className="h-36 rounded-xl" />
      <Skeleton className="h-36 rounded-xl" />
    </div>
  );
}
