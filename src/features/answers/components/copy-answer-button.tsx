"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { hasPlaceholder } from "../answers";

export function CopyAnswerButton({ question, text }: { question: string; text: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      toast.error("Não consegui copiar. Selecione o texto e copie.");
      return;
    }
    setCopied(true);
    if (hasPlaceholder(text)) {
      toast.warning("Copiada com {empresa} ou {cargo} no texto.", {
        description: "Copie pela página da candidatura para o app trocar pelos dados da vaga.",
      });
    } else toast.success("Resposta copiada.");
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={handleCopy} aria-label={`Copiar resposta: ${question}`}>
      {copied ? <Check /> : <Copy />} {copied ? "Copiada" : "Copiar"}
    </Button>
  );
}
