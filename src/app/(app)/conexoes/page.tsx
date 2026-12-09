import { CalendarClock, Mail, MessageCircle, ShieldCheck, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser, requireUser } from "@/features/auth/session";
import { ConnectEmail } from "@/features/inbox/components/connect-email";
import { getInboxData } from "@/features/inbox/queries";
import { scriptHealth } from "@/features/inbox/script-health";
import { buildDailyReport } from "@/features/report/build";
import { loadSnapshotForUser } from "@/features/report/load";
import { renderReportEmail } from "@/features/report/render";
import { getWhatsAppStatus } from "@/features/whatsapp/actions";
import { ConnectWhatsApp } from "@/features/whatsapp/components/connect-whatsapp";
import { getWhatsAppConfig } from "@/features/whatsapp/config";
import { formatDateTime, todayISO } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Conexões" };

export default function ConnectionsPage() {
  // Sem o número configurado no servidor, o WhatsApp nem aparece: não há o que a pessoa possa fazer.
  const whatsapp = getWhatsAppConfig() !== null;
  return (
    <div className="w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <PageHeader
        title="Conexões"
        description={
          whatsapp
            ? "Respostas das empresas chegando sozinhas, um resumo por dia e um assistente no WhatsApp. Tudo grátis."
            : "Respostas das empresas chegando sozinhas e um resumo por dia no seu e-mail. Tudo grátis."
        }
      />

      <Card id="email">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mail className="size-4 text-muted-foreground" /> E-mail (Gmail)
          </CardTitle>
          <CardDescription>
            Um script do Google, rodando na sua própria conta, envia os e-mails de processos seletivos para a caixa de
            entrada do app e manda o resumo diário para você.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <Suspense fallback={<Skeleton className="h-5 w-64" />}>
            <EmailStatus />
          </Suspense>
          <Suspense fallback={<Skeleton className="h-9 w-72" />}>
            <EmailConnect />
          </Suspense>
        </CardContent>
      </Card>

      {whatsapp && (
        <Card id="whatsapp">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MessageCircle className="size-4 text-muted-foreground" /> WhatsApp
            </CardTitle>
            <CardDescription>
              Pergunte ao assistente quando quiser: “resumo”, “prazos”, “andamento” ou o nome de uma empresa. Encaminhe
              para ele mensagens de recrutadores e elas viram sugestões. Ele só responde quando você escreve, e por isso é
              grátis.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense fallback={<Skeleton className="h-9 w-48" />}>
              <WhatsAppSection />
            </Suspense>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarClock className="size-4 text-muted-foreground" /> Prévia do resumo de hoje
          </CardTitle>
          <CardDescription>É este e-mail que chega todo dia no horário escolhido.</CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
            <ReportPreview />
          </Suspense>
        </CardContent>
      </Card>

      <div className="flex gap-3 rounded-xl border bg-muted/30 p-4 text-sm">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-green-600 dark:text-green-400" />
        <p className="text-muted-foreground">
          <strong className="font-medium text-foreground">Privacidade:</strong> o script só envia e-mails de plataformas de
          recrutamento ou com assunto de processo seletivo, e o app guarda apenas um trecho de cada um. Para desligar,
          rode a função <code className="font-mono text-xs">desligar</code> no script.
          {whatsapp &&
            " O assistente do WhatsApp só responde ao número que você conectou com o código; para desligá-lo, use o botão Desconectar ou mande “desvincular”."}
        </p>
      </div>
    </div>
  );
}

async function EmailStatus() {
  const { settings } = await getInboxData();
  const health = scriptHealth(settings);

  if (health.state === "sem-script") return <p className="text-sm text-muted-foreground">Ainda não conectado.</p>;
  if (health.state === "nunca-rodou") {
    return (
      <p className="text-sm text-muted-foreground">
        Script gerado.{" "}
        {settings.lastEmailAt
          ? `Última mensagem recebida em ${formatDateTime(settings.lastEmailAt)}.`
          : "Nenhuma mensagem recebida ainda."}{" "}
        Se você colou o script antes desta versão, gere e cole de novo: daqui para frente ele se atualiza sozinho.
      </p>
    );
  }
  if (health.state === "parado" || health.state === "erro") {
    return (
      <div role="alert" className="flex gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
        <div className="space-y-1">
          <p className="font-medium">
            {health.state === "parado"
              ? `O script parou: a última rodada foi em ${formatDateTime(health.lastContactAt)}.`
              : "A última rodada do script deu erro."}
          </p>
          {health.state === "erro" && <p className="font-mono text-xs break-words text-muted-foreground">{health.error}</p>}
          <p className="text-muted-foreground">
            {health.state === "parado"
              ? "Ele roda a cada 10 minutos. No Apps Script, veja em Acionadores se o agendamento ainda existe e em Execuções o motivo; se precisar, rode a função configurar de novo."
              : "No Apps Script, veja em Execuções o que aconteceu. Se o token não vale mais, gere um script novo aqui e cole de novo."}
          </p>
        </div>
      </div>
    );
  }
  return (
    <p className="text-sm">
      <span className="font-medium text-green-700 dark:text-green-400">Conectado.</span>{" "}
      <span className="text-muted-foreground">
        O script conferiu o Gmail pela última vez em {formatDateTime(health.lastContactAt)}.
        {health.outdated &&
          " Há uma versão nova do script, que avisa aqui quando algo dá errado: gere e cole de novo quando puder."}
      </span>
    </p>
  );
}

async function EmailConnect() {
  const [user, data] = await Promise.all([getCurrentUser(), getInboxData()]);
  return <ConnectEmail hasToken={data.settings.hasToken} isDemo={Boolean(user?.isDemo)} />;
}

async function WhatsAppSection() {
  const user = await getCurrentUser();
  const enabled = getWhatsAppConfig() !== null;
  const status = enabled ? await getWhatsAppStatus() : null;
  return (
    <ConnectWhatsApp
      enabled={enabled}
      isDemo={Boolean(user?.isDemo)}
      status={status?.ok ? status.data : { linked: false, phone: null, linkedAt: null }}
    />
  );
}

async function ReportPreview() {
  const user = await requireUser();
  const supabase = await createClient();
  const report = buildDailyReport(await loadSnapshotForUser(supabase, user.id), todayISO());
  const appUrl = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
  const { html } = renderReportEmail(report, appUrl);
  return (
    <iframe
      title="Prévia do resumo diário"
      srcDoc={html}
      sandbox=""
      className="h-[560px] w-full rounded-lg border bg-white"
    />
  );
}
