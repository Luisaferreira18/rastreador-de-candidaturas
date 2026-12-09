"use client";

import { Link2, Loader2 } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { importJobFromLink } from "../import-action";
import { missingFields, type ImportedValues } from "../schema";

type Status = { tone: "ok" | "error"; message: string };

function describe(values: ImportedValues, fromLinkedIn: boolean): string {
  const missing = missingFields(values);
  if (fromLinkedIn) {
    return values.company
      ? "O LinkedIn não permite ler a vaga. Empresa e cargo vieram do texto do link: confira e complete o resto."
      : "O LinkedIn não permite ler a vaga, e esse link só tem o número dela. Guardei o endereço: preencha o resto.";
  }
  return missing.length > 0
    ? `Campos preenchidos. A vaga não informa ${missing.join(" nem ")}: confira antes de salvar.`
    : "Campos preenchidos. Confira antes de salvar.";
}

/** Preenche o formulário com a vaga do link. Nada é salvo: a pessoa confere antes. */
export function ImportFromLink({ disabled, onImported }: { disabled: boolean; onImported: (values: ImportedValues) => void }) {
  const id = useId();
  const [link, setLink] = useState("");
  const [status, setStatus] = useState<Status | null>(null);
  const [loading, startLoading] = useTransition();

  function handleImport() {
    if (!link.trim() || loading) return;
    setStatus(null);
    startLoading(async () => {
      const result = await importJobFromLink(link);
      if (!result.ok) {
        setStatus({ tone: "error", message: result.error });
        return;
      }
      onImported(result.data.values);
      setStatus({ tone: "ok", message: describe(result.data.values, result.data.source === "linkedin") });
      toast.success("Vaga importada do link.");
    });
  }

  return (
    <div className="rounded-xl border bg-muted/30 p-4">
      <FormField
        id={id}
        label="Importar de um endereço"
        error={status?.tone === "error" ? status.message : undefined}
        hint={status?.message ?? "Cole o endereço da vaga na Gupy, no Lever, no Greenhouse ou no LinkedIn."}
      >
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id={id}
            type="url"
            inputMode="url"
            placeholder="https://empresa.gupy.io/jobs/..."
            value={link}
            onChange={(event) => setLink(event.target.value)}
            onKeyDown={(event) => {
              // Enter aqui importa, em vez de enviar o formulário.
              if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) {
                event.preventDefault();
                handleImport();
              }
            }}
            disabled={disabled || loading}
            aria-invalid={status?.tone === "error" ? true : undefined}
            aria-describedby={status?.tone === "error" ? `${id}-error` : `${id}-hint`}
          />
          <Button type="button" variant="secondary" onClick={handleImport} disabled={disabled || loading || !link.trim()}>
            {loading ? <Loader2 className="animate-spin" /> : <Link2 />} Preencher
          </Button>
        </div>
      </FormField>
      <p role="status" className="sr-only">
        {loading ? "Lendo a vaga…" : status?.tone === "ok" ? status.message : ""}
      </p>
    </div>
  );
}
