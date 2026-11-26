"use client";

import { Check, CircleCheck, Copy, ExternalLink, KeyRound, Loader2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { generateInboxToken, getInboxContact } from "../actions";
import { DEFAULT_REPORT_HOUR, buildAppsScript } from "../apps-script";

const HOURS = [6, 7, 8, 9, 10, 12, 18, 20];
const OFF = "desligado";
/** Abre um projeto novo e vazio no Google Apps Script. */
const NEW_SCRIPT_URL = "https://script.new";
const POLL_MS = 5000;
/** Relógios do navegador e do banco podem diferir um pouco. */
const CLOCK_MARGIN_MS = 60_000;

/** Gera o token, guia a instalação do script e avisa quando ele rodou. */
export function ConnectEmail({ hasToken, isDemo }: { hasToken: boolean; isDemo: boolean }) {
  const uid = useId();
  const [hour, setHour] = useState(String(DEFAULT_REPORT_HOUR));
  const [script, setScript] = useState<string | null>(null);
  const [site, setSite] = useState<string | null>(null);
  const [generatedAt, setGeneratedAt] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  function handleGenerate() {
    startTransition(async () => {
      const result = await generateInboxToken();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const origin = window.location.origin;
      setSite(origin);
      setGeneratedAt(Date.now());
      setScript(
        buildAppsScript({ site: origin, token: result.data.token, reportHour: hour === OFF ? null : Number(hour) }),
      );
      setCopied(false);
    });
  }

  async function handleCopy() {
    if (!script) return;
    try {
      await navigator.clipboard.writeText(script);
      setCopied(true);
      toast.success("Script copiado.");
    } catch {
      toast.error('Não consegui copiar. Abra "Ver o script", selecione o texto e copie.');
    }
  }

  const isLocal = site !== null && /localhost|127\.0\.0\.1/.test(site);

  if (script && generatedAt !== null) {
    return (
      <div className="space-y-4">
        {isLocal && (
          <p className="flex gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
            <span>
              Você está em <strong>localhost</strong>: o Google não consegue falar com o seu computador. Gere o script
              de novo no endereço publicado para ele funcionar de verdade.
            </span>
          </p>
        )}
        <ol className="space-y-4">
          <Step number={1} done={copied} title="Copie o script">
            <p>Ele já vem com o seu token pessoal, que aparece só agora.</p>
            <Button size="sm" variant={copied ? "outline" : "default"} onClick={handleCopy} className="mt-2">
              {copied ? <Check /> : <Copy />}
              {copied ? "Copiado" : "Copiar script"}
            </Button>
          </Step>
          <Step number={2} title="Abra um projeto novo no Google">
            <p>
              Apague o que estiver no editor, cole com <Kbd>Ctrl+V</Kbd> e salve com <Kbd>Ctrl+S</Kbd>.
            </p>
            <Button size="sm" variant="outline" asChild className="mt-2">
              <a href={NEW_SCRIPT_URL} target="_blank" rel="noopener noreferrer">
                <ExternalLink /> Abrir o Google Apps Script
              </a>
            </Button>
          </Step>
          <Step number={3} title="Escolha “configurar” e clique em Executar">
            <p>
              O Google pede autorização e avisa “app não verificado”, porque o script é seu e não de uma empresa.
              Clique em <strong>Avançado</strong>, depois em <strong>Acessar</strong> e em <strong>Permitir</strong>.
            </p>
          </Step>
        </ol>
        <ContactStatus since={generatedAt - CLOCK_MARGIN_MS} />
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Ver o script</summary>
          <pre className="scrollbar-thin mt-2 max-h-80 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs leading-relaxed">
            {script}
          </pre>
        </details>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Leva uns dois minutos: você gera o script aqui, cola no Google e autoriza. Depois disso, as respostas das
        empresas chegam sozinhas, e o app avisa nesta tela quando der certo.
      </p>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-hour`} className="text-xs text-muted-foreground">
            Resumo diário no Gmail
          </Label>
          <Select value={hour} onValueChange={setHour} disabled={pending || isDemo}>
            <SelectTrigger id={`${uid}-hour`} size="sm" className="w-full sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HOURS.map((value) => (
                <SelectItem key={value} value={String(value)}>
                  Todo dia às {value}h
                </SelectItem>
              ))}
              <SelectItem value={OFF}>Não quero o resumo</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button onClick={handleGenerate} disabled={pending || isDemo}>
          {pending ? <Loader2 className="animate-spin" /> : <KeyRound />}
          {hasToken ? "Gerar novo script" : "Gerar meu script"}
        </Button>
        <p className="text-xs text-muted-foreground sm:pb-2">
          {isDemo
            ? "Na conta de demonstração esta opção fica desligada."
            : hasToken
              ? "Gerar de novo desativa o script anterior."
              : "Grátis e sem instalar nada."}
        </p>
      </div>
    </div>
  );
}

function Step({
  number,
  title,
  done = false,
  children,
}: {
  number: number;
  title: string;
  done?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="flex gap-3 text-sm">
      <span
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
          done ? "bg-green-500/15 text-green-700 dark:text-green-400" : "bg-primary/10 text-primary",
        )}
      >
        {done ? <Check className="size-3.5" /> : number}
      </span>
      <div className="space-y-1 pt-0.5">
        <p className="font-medium">{title}</p>
        <div className="text-muted-foreground">{children}</div>
      </div>
    </li>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border bg-muted px-1 py-0.5 font-mono text-xs text-foreground">{children}</kbd>;
}

/** Confere de tempos em tempos se o script já falou com o app depois de gerado. */
function ContactStatus({ since }: { since: number }) {
  const [contactAt, setContactAt] = useState<string | null>(null);

  useEffect(() => {
    if (contactAt) return;
    let active = true;
    const check = async () => {
      const result = await getInboxContact();
      const last = result.ok ? result.data.lastContactAt : null;
      if (active && last && new Date(last).getTime() >= since) setContactAt(last);
    };
    const timer = window.setInterval(check, POLL_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [contactAt, since]);

  if (contactAt) {
    return (
      <div role="status" className="flex gap-3 rounded-lg border border-green-500/30 bg-green-500/5 p-3 text-sm">
        <CircleCheck className="mt-0.5 size-4 shrink-0 text-green-600 dark:text-green-400" />
        <div>
          <p className="font-medium text-green-800 dark:text-green-300">Conectado!</p>
          <p className="text-muted-foreground">
            O script rodou em {formatDateTime(contactAt)}. Os e-mails dos últimos 14 dias já estão chegando na{" "}
            <Link href="/caixa-de-entrada" className="font-medium text-foreground underline underline-offset-4">
              Caixa de entrada
            </Link>
            , e o Gmail é conferido a cada 10 minutos.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="flex items-center gap-3 rounded-lg border border-dashed p-3 text-sm text-muted-foreground"
    >
      <Loader2 className="size-4 shrink-0 animate-spin" />
      Esperando o script rodar. Esta mensagem muda sozinha quando der certo.
    </div>
  );
}
