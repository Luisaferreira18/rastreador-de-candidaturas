import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GMAIL_QUERY } from "@/features/inbox/apps-script";
import { parseMessage } from "@/features/inbox/parser";
import { planInboxItem, type PlanApplication, type PlanItem } from "@/features/inbox/plan";

type Email = { plataforma: string; from: string; subject: string; date: string; body: string; esperado: { company: string; roleTitle: string } };
const { emails } = JSON.parse(readFileSync(new URL("./fixtures/inbox/confirmacoes.json", import.meta.url), "utf8")) as { emails: Email[] };

function itemFrom(email: Email): PlanItem {
  const parsed = parseMessage({ ...email, receivedOn: email.date.slice(0, 10) });
  return {
    kind: parsed.kind,
    suggested_stage: parsed.stage,
    company: parsed.company,
    role_title: parsed.roleTitle,
    platform: parsed.platform,
    task_title: parsed.taskTitle,
    due_date: parsed.dueDate,
    received_at: email.date,
    sender: email.from,
  };
}

const app = (id: string, company: string, role_title: string, stage: PlanApplication["stage"]): PlanApplication => ({
  id,
  company,
  role_title,
  stage,
  applied_at: null,
  updated_at: "2026-11-07T18:00:00Z",
});

describe("confirmações de inscrição", () => {
  it.each(emails.map((email) => [email.plataforma, email] as const))("lê empresa e cargo: %s", (_, email) => {
    expect(parseMessage({ ...email, receivedOn: email.date.slice(0, 10) })).toMatchObject({
      relevant: true,
      kind: "confirmacao",
      confidence: "alta",
      ...email.esperado,
    });
  });

  it.each(emails.map((email) => [email.plataforma, email] as const))(
    "sem candidatura parecida, cria no quadro com a data do e-mail: %s",
    (_, email) => {
      expect(planInboxItem(itemFrom(email), [])).toMatchObject({
        action: "criar",
        company: email.esperado.company,
        roleTitle: email.esperado.roleTitle,
        stage: "enviada",
        appliedAt: email.date.slice(0, 10),
      });
    },
  );

  it("a vaga já estava em \"Quero me candidatar\": passa para enviada com a data da candidatura", () => {
    const gupy = emails.find((email) => email.from === "no-reply@gupy.com.br")!;
    const board = [app("c1", "Certsys", "ADMINISTRADOR DE DADOS - POWERDESIGNER", "quero_candidatar")];
    expect(planInboxItem(itemFrom(gupy), board)).toMatchObject({
      action: "atualizar",
      applicationId: "c1",
      stage: "enviada",
      setAppliedAt: "2026-11-07",
    });
  });

  it("outra vaga na mesma empresa: é uma candidatura nova, não pergunta", () => {
    const lever = emails.find((email) => email.plataforma === "lever")!;
    const board = [app("c2", "CI&T", "Engenheiro de Dados", "enviada")];
    expect(planInboxItem(itemFrom(lever), board)).toMatchObject({ action: "criar", company: "CI&T", roleTitle: "Data Analyst Jr" });
  });

  it("a busca do Gmail inclui o domínio de e-mail do Greenhouse", () => {
    expect(GMAIL_QUERY).toContain("greenhouse-mail.io");
  });
});
