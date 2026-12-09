"use client";

import { Loader2 } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { registerCurrentResume } from "../actions";

/** Registra com um clique que o currículo enviado foi o que está no app. */
export function RegisterCurrentResume({ applicationId, current }: { applicationId: string; current: string }) {
  const [saving, startSaving] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      size="xs"
      className="mt-1 h-auto max-w-full py-1 text-left whitespace-normal"
      disabled={saving}
      onClick={() =>
        startSaving(async () => {
          const result = await registerCurrentResume(applicationId);
          if (result.ok) toast.success("Currículo registrado nesta candidatura.");
          else toast.error(result.error);
        })
      }
    >
      {saving && <Loader2 className="animate-spin" />} Enviei o atual: {current}
    </Button>
  );
}
