import { CircleCheck, CircleMinus, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { SOURCE_NAMES, type SourceStatus } from "../search/types";

const ICONS = {
  ok: { icon: CircleCheck, className: "text-green-600 dark:text-green-400", label: "lida" },
  "sem-novidade": { icon: CircleMinus, className: "text-muted-foreground", label: "sem novidade" },
  "nao-lida": { icon: CircleMinus, className: "text-muted-foreground", label: "não lida" },
  "fora-do-ar": { icon: TriangleAlert, className: "text-amber-700 dark:text-amber-400", label: "fora do ar" },
} as const;

/** Como foi cada fonte de concursos na última busca, com o que fazer quando falhou. */
export function SourceStatusList({ sources }: { sources: readonly SourceStatus[] }) {
  return (
    <ul className="grid gap-2 rounded-lg border bg-muted/20 p-3 text-xs sm:grid-cols-2" aria-label="Fontes da última busca">
      {sources.map((source) => {
        const { icon: Icon, className, label } = ICONS[source.status] ?? ICONS["nao-lida"];
        return (
          <li key={source.source} className="flex gap-2">
            <Icon className={cn("mt-px size-3.5 shrink-0", className)} aria-hidden />
            <div className="min-w-0 space-y-0.5">
              <p>
                <span className="font-medium">{SOURCE_NAMES[source.source]}</span>
                <span className="text-muted-foreground"> · {label}</span>
              </p>
              <p className="text-muted-foreground">{source.detail}</p>
              {source.hint && <p className="text-muted-foreground">{source.hint}</p>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
