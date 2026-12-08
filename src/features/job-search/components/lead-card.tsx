"use client";

import {
  AlertTriangle,
  CalendarX2,
  CalendarClock,
  Check,
  ChevronRight,
  Clock,
  ExternalLink,
  Gift,
  Loader2,
  Plus,
  Undo2,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { CompanyAvatar } from "@/components/company-avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { diffDaysISO, formatCurrency, formatDate, formatRelativeDay, timestampToISODate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { addLeadToBoard, dismissLead, restoreLead } from "../actions";
import { closedLabel, scoreTone, type JobLead } from "../lead";
import { SOURCE_LABELS } from "../types";

const TONE_CLASSES = {
  alta: "bg-green-500/10 text-green-700 ring-green-500/25 dark:text-green-400",
  boa: "bg-primary/10 text-primary ring-primary/20",
  media: "bg-amber-500/10 text-amber-700 ring-amber-500/25 dark:text-amber-400",
} as const;

export function ScoreBadge({ score, className }: { score: number; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-xs font-semibold tabular-nums ring-1 ring-inset sm:size-12 sm:text-sm",
        TONE_CLASSES[scoreTone(score)],
        className,
      )}
      title={`${score}% compatível com o seu perfil`}
    >
      {score}%<span className="sr-only"> compatível</span>
    </span>
  );
}

function publishedLabel(publishedAt: string | null, today: string): string | null {
  if (!publishedAt) return null;
  const day = timestampToISODate(publishedAt);
  const age = diffDaysISO(day, today);
  if (age < 0) return null;
  return age <= 30 ? `publicada ${formatRelativeDay(day, today)}` : `publicada em ${formatDate(day)}`;
}

/** "Bolsa" para estágio, "Salário" para o resto. */
function payLabel(jobType: JobLead["job_type"]): string {
  if (jobType === "estagio") return "Bolsa de";
  return jobType ? "Salário de" : "Remuneração de";
}

/** Bolsa, horário e prazo, quando a vaga informa: o que se olha primeiro. */
function LeadFacts({ lead, today }: { lead: JobLead; today: string }) {
  const deadlineDays = lead.deadline ? diffDaysISO(today, lead.deadline) : null;
  const deadline = lead.deadline !== null && deadlineDays !== null && deadlineDays >= 0 ? lead.deadline : null;
  if (lead.salary_cents === null && !lead.workload && !deadline) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      {lead.salary_cents !== null && (
        <span className="inline-flex items-center gap-1">
          <Wallet className="size-3.5 shrink-0" aria-hidden />
          {payLabel(lead.job_type)}{" "}
          <span className="font-medium text-foreground tabular-nums">{formatCurrency(lead.salary_cents)}</span>
        </span>
      )}
      {lead.workload && (
        <span className="inline-flex items-center gap-1">
          <Clock className="size-3.5 shrink-0" aria-hidden />
          <span className="sr-only">Horário: </span>
          {lead.workload}
        </span>
      )}
      {deadline && (
        <span
          className={cn(
            "inline-flex items-center gap-1",
            deadlineDays !== null && deadlineDays <= 3 && "font-medium text-amber-700 dark:text-amber-400",
          )}
        >
          <CalendarClock className="size-3.5 shrink-0" aria-hidden />
          Inscrições até {formatDate(deadline)} ({formatRelativeDay(deadline, today)})
        </span>
      )}
    </p>
  );
}

/** Motivos e benefícios ficam recolhidos: a lista fica fácil de passar o olho. */
function LeadReasons({ lead }: { lead: JobLead }) {
  if (lead.reasons.length === 0 && lead.benefits.length === 0) return null;
  const summary = [
    lead.reasons.length > 0 ? `${lead.reasons.length} ${lead.reasons.length === 1 ? "motivo" : "motivos"}` : null,
    lead.benefits.length > 0
      ? `${lead.benefits.length} ${lead.benefits.length === 1 ? "benefício" : "benefícios"}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <details className="group min-w-0 text-xs">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden />
        Por que combina <span className="text-muted-foreground/80">({summary})</span>
      </summary>
      <div className="mt-2 space-y-2 pl-4">
        {lead.reasons.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Por que combina">
            {lead.reasons.map((reason) => (
              <li key={reason} className="inline-flex max-w-full items-center gap-1 rounded-md border bg-muted/40 px-1.5 py-0.5">
                <Check className="size-3 shrink-0 text-green-600 dark:text-green-400" aria-hidden />
                <span className="truncate">{reason}</span>
              </li>
            ))}
          </ul>
        )}
        {lead.benefits.length > 0 && (
          <p className="flex items-start gap-1 text-muted-foreground">
            <Gift className="mt-px size-3.5 shrink-0" aria-hidden />
            <span>
              <span className="sr-only">Benefícios: </span>
              {lead.benefits.join(" · ")}
            </span>
          </p>
        )}
      </div>
    </details>
  );
}

/** Uma vaga sugerida: por que combina e o que fazer com ela. */
export function LeadCard({ lead, today }: { lead: JobLead; today: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handleAdd() {
    startTransition(async () => {
      const result = await addLeadToBoard(lead.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${lead.company} foi para "Quero me candidatar"`, {
        description: "A candidatura já tem o link, o local e o tipo de vaga.",
        action: { label: "Abrir", onClick: () => router.push(`/candidaturas/${result.data.applicationId}`) },
      });
    });
  }

  function handleDismiss() {
    startTransition(async () => {
      const result = await dismissLead(lead.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast("Vaga descartada", {
        description: "Ela não volta nas próximas buscas.",
        action: {
          label: "Desfazer",
          onClick: () => {
            void restoreLead(lead.id).then((undo) => {
              if (!undo.ok) toast.error(undo.error);
            });
          },
        },
      });
    });
  }

  function handleRestore() {
    startTransition(async () => {
      const result = await restoreLead(lead.id);
      if (result.ok) toast.success("Vaga de volta na lista de novas.");
      else toast.error(result.error);
    });
  }

  const published = publishedLabel(lead.published_at, today);
  const meta = [lead.location, SOURCE_LABELS[lead.source], published].filter(Boolean).join(" · ");

  return (
    <Card className={cn("gap-3 p-4 transition-opacity", pending && "opacity-60")}>
      <div className="flex items-start gap-3">
        <CompanyAvatar name={lead.company} logoUrl={lead.logo_url} className="size-10 rounded-lg text-sm" />
        <div className="min-w-0 flex-1">
          <a
            href={lead.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex max-w-full items-baseline gap-1.5 font-medium outline-none hover:underline focus-visible:underline"
          >
            <span className="line-clamp-2">{lead.title}</span>
            <ExternalLink className="size-3.5 shrink-0 translate-y-0.5 text-muted-foreground" aria-hidden />
            <span className="sr-only">(abre a vaga em outra aba)</span>
          </a>
          <p className="line-clamp-2 text-sm text-muted-foreground">
            <span className="font-medium text-foreground/80">{lead.company}</span>
            {meta && ` · ${meta}`}
          </p>
        </div>
        <ScoreBadge score={lead.score} className="sm:size-10 sm:text-xs" />
      </div>

      <div className="space-y-2 sm:pl-13">
        {lead.closed_at && (
          <p className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
            <CalendarX2 className="size-3.5 shrink-0" aria-hidden />
            {closedLabel(lead.closed_reason)}
          </p>
        )}
        <LeadFacts lead={lead} today={today} />

        {lead.warnings.length > 0 && (
          <ul className="space-y-1">
            {lead.warnings.map((warning) => (
              <li key={warning} className="flex items-start gap-1.5 text-xs text-amber-800 dark:text-amber-300">
                <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
                <span>{warning}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <LeadReasons lead={lead} />
          <div className="ml-auto flex gap-2">
            {lead.status === "nova" && (
              <>
                <Button size="sm" variant="ghost" onClick={handleDismiss} disabled={pending}>
                  <X /> Descartar
                </Button>
                {/* Vaga encerrada não vai para o quadro: não dá mais para se candidatar. */}
                {!lead.closed_at && (
                  <Button size="sm" onClick={handleAdd} disabled={pending}>
                    {pending ? <Loader2 className="animate-spin" /> : <Plus />}
                    Adicionar ao quadro
                  </Button>
                )}
              </>
            )}
            {lead.status === "adicionada" && lead.application_id && (
              <Button size="sm" variant="outline" asChild>
                <Link href={`/candidaturas/${lead.application_id}`}>Ver candidatura</Link>
              </Button>
            )}
            {lead.status === "descartada" && (
              <Button size="sm" variant="ghost" onClick={handleRestore} disabled={pending}>
                <Undo2 /> Restaurar
              </Button>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
