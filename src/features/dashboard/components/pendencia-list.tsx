"use client";

import Link from "next/link";
import { startTransition, useOptimistic } from "react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import type { TaskWithParent } from "@/features/applications/types";
import { setTaskDone } from "@/features/tasks/actions";
import { dueStatus } from "@/features/tasks/upcoming";
import { formatRelativeDay } from "@/lib/format";
import { cn } from "@/lib/utils";

const TONES = {
  overdue: "text-red-600 dark:text-red-400",
  today: "text-amber-700 dark:text-amber-400",
  soon: "text-foreground",
  later: "text-muted-foreground",
  none: "text-muted-foreground",
  done: "text-muted-foreground",
} as const;

/** Pendências de todas as candidaturas: as com prazo primeiro, as sem prazo no fim. */
export function PendenciaList({ tasks, today }: { tasks: TaskWithParent[]; today: string }) {
  const [visible, removeOptimistic] = useOptimistic(tasks, (current, id: string) => current.filter((task) => task.id !== id));

  function complete(task: TaskWithParent) {
    startTransition(async () => {
      removeOptimistic(task.id);
      const result = await setTaskDone(task.id, true);
      if (!result.ok) toast.error(result.error);
      else toast.success(`Concluída: ${task.title}`);
    });
  }

  return (
    <ul className="divide-y" aria-label="Pendências">
      {visible.map((task) => (
        <li key={task.id} className="flex items-start gap-3 py-2 first:pt-0 last:pb-0">
          <Checkbox checked={false} onCheckedChange={() => complete(task)} className="mt-0.5" aria-label={`Concluir: ${task.title}`} />
          <div className="min-w-0 flex-1">
            <p className="text-sm leading-5 break-words">{task.title}</p>
            <Link
              href={task.parent.href}
              className="mt-0.5 inline-flex max-w-full items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <span aria-hidden className={cn("inline-block size-1.5 shrink-0 rounded-full", task.parent.dot)} />
              <span className="truncate">{task.parent.name}</span>
            </Link>
          </div>
          <span className={cn("shrink-0 text-xs", TONES[dueStatus(task, today)])}>
            {task.due_date ? formatRelativeDay(task.due_date, today) : "sem prazo"}
          </span>
        </li>
      ))}
    </ul>
  );
}
