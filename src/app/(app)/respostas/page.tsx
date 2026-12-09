import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { AnswerBank } from "@/features/answers/components/answer-bank";
import { listAnswers } from "@/features/answers/queries";

export const metadata: Metadata = { title: "Respostas prontas" };

export default function AnswersPage() {
  return (
    <div className="w-full max-w-3xl space-y-6 px-4 py-6 sm:px-6">
      <PageHeader
        title="Respostas prontas"
        description="O que os formulários de candidatura sempre perguntam. Escreva uma vez e copie quando precisar."
      />
      <Suspense fallback={<AnswersSkeleton />}>
        <Answers />
      </Suspense>
      <p className="text-xs text-muted-foreground">
        Não guarde aqui CPF, documentos, senhas ou dados de pagamento. O app não preenche nem envia formulários por você.
      </p>
    </div>
  );
}

async function Answers() {
  return <AnswerBank answers={await listAnswers()} />;
}

function AnswersSkeleton() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-24 w-full rounded-xl" />
      <Skeleton className="h-24 w-full rounded-xl" />
    </div>
  );
}
