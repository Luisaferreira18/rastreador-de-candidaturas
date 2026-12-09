import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseMessage } from "@/features/inbox/parser";
import { planInboxItem, type PlanItem } from "@/features/inbox/plan";
import { looksLikePersonName } from "@/lib/person-name";

type Email = { caso: string; from: string; subject: string; body: string };
const fixture = JSON.parse(readFileSync(new URL("./fixtures/inbox/nao-sao-processo.json", import.meta.url), "utf8")) as {
  ignorar: Email[];
  manter: Email[];
};
const ON = "2026-12-07";
const parse = (email: Email) => parseMessage({ ...email, receivedOn: ON });

describe("e-mails que não são de processo seletivo", () => {
  it.each(fixture.ignorar.map((email) => [email.caso, email] as const))("ignora: %s", (_, email) => {
    expect(parse(email).relevant).toBe(false);
  });

  it.each(fixture.manter.map((email) => [email.caso, email] as const))("mantém: %s", (_, email) => {
    expect(parse(email).relevant).toBe(true);
  });

  it("confirmação do LinkedIn continua lendo a empresa", () => {
    expect(parse(fixture.manter[0])).toMatchObject({ kind: "confirmacao", company: "Stone" });
  });
});

describe("nome de pessoa nunca vira empresa", () => {
  it("reconhece nomes e deixa empresas em paz", () => {
    expect(looksLikePersonName("Carla Mendes")).toBe(true);
    expect(looksLikePersonName("Renê Guimarães")).toBe(true);
    expect(looksLikePersonName("MARIANA COSTA LIMA")).toBe(true);
    expect(looksLikePersonName("Nuvem Pay")).toBe(false);
    expect(looksLikePersonName("Stone")).toBe(false);
    expect(looksLikePersonName("Paulo Cunha Advogados")).toBe(false);
    expect(looksLikePersonName("Banco Exemplo")).toBe(false);
  });

  it("recrutadora pelo LinkedIn: a empresa fica em branco, não com o nome dela", () => {
    expect(parse(fixture.manter[1])).toMatchObject({ relevant: true, kind: "entrevista_rh", company: null });
  });

  it("o plano não cria candidatura com nome de pessoa; espera a escolha", () => {
    const item: PlanItem = {
      kind: "confirmacao",
      suggested_stage: "enviada",
      company: "Renê Guimarães",
      role_title: null,
      platform: "linkedin",
      task_title: null,
      due_date: null,
      received_at: "2026-12-07T10:00:00Z",
    };
    expect(planInboxItem(item, [])).toEqual({
      action: "nada",
      reason: '"Renê Guimarães" parece nome de pessoa. Escolha a candidatura ou informe a empresa.',
      needsChoice: true,
    });
    // Se a pessoa digitar a empresa na tela, vale o que ela digitou.
    expect(planInboxItem(item, [], { company: "Renê Guimarães Consultoria" })).toMatchObject({ action: "criar" });
  });
});
