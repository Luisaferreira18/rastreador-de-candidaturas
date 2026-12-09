import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseMessage } from "@/features/inbox/parser";
import { findApplication, planInboxItem, roleSimilarity, type PlanApplication, type PlanItem } from "@/features/inbox/plan";

const FCAMARA = JSON.parse(readFileSync(new URL("./fixtures/inbox/convite-entrevista-fcamara.json", import.meta.url), "utf8")) as {
  from: string;
  subject: string;
  body: string;
};
const ON = "2026-12-07";

function app(id: string, company: string, role_title: string, stage: PlanApplication["stage"] = "enviada"): PlanApplication {
  return { id, company, role_title, stage, applied_at: "2026-11-06", updated_at: `2026-11-06T13:52:${id.padStart(2, "0")}Z` };
}

/** O quadro real: dois cards "Fcamara · Engenheiro de dados". */
const BOARD = [app("1", "Fcamara", "Engenheiro de dados"), app("2", "Fcamara", "Engenheiro de dados"), app("3", "Stone", "Analista de Dados")];

function itemFrom(email: { from: string; subject: string; body: string }): PlanItem {
  const parsed = parseMessage({ ...email, receivedOn: ON });
  return {
    kind: parsed.kind,
    suggested_stage: parsed.stage,
    company: parsed.company,
    role_title: parsed.roleTitle,
    platform: parsed.platform,
    task_title: parsed.taskTitle,
    due_date: parsed.dueDate,
    received_at: "2026-12-07T10:00:00Z",
    sender: email.from,
  };
}

describe("convite de entrevista da FCamara (caso real)", () => {
  it("é entrevista técnica, com o cargo do assunto", () => {
    expect(parseMessage({ ...FCAMARA, receivedOn: ON })).toMatchObject({
      kind: "entrevista_tecnica",
      stage: "entrevista_tecnica",
      roleTitle: "Desenvolvedor Python / Analista de dados",
      dueDate: "2026-12-10",
    });
  });

  it("sem card com esse cargo, pede para escolher em vez de ligar ao de Engenheiro de dados", () => {
    const plan = planInboxItem(itemFrom(FCAMARA), BOARD);
    expect(plan).toMatchObject({ action: "nada", needsChoice: true });
    expect(plan.action === "nada" && plan.reason).toBe(
      'Fcamara tem 2 candidaturas, mas nenhuma com o cargo "Desenvolvedor Python / Analista de dados". Escolha a candidatura ou crie uma nova.',
    );
  });

  it("com um card de Analista de dados na FCamara, liga a ele e move para Entrevista técnica", () => {
    const board = [...BOARD, app("4", "FCamara", "Analista de Dados Júnior")];
    expect(planInboxItem(itemFrom(FCAMARA), board)).toMatchObject({
      action: "atualizar",
      applicationId: "4",
      stage: "entrevista_tecnica",
      task: { title: "Entrevista técnica", dueDate: "2026-12-10" },
    });
  });

  it("acha a empresa pelo domínio do remetente quando o e-mail não diz o nome", () => {
    const board = [app("5", "FCamara", "Desenvolvedor Python")];
    expect(findApplication(null, "Desenvolvedor Python", board, "fcinterview.fcamara.com.br").application?.id).toBe("5");
    // Domínio de plataforma não é empresa.
    expect(findApplication(null, null, [app("6", "Gupy", "Analista")], "gupy.io").application).toBeNull();
  });
});

describe("parecença entre cargos", () => {
  it.each([
    ["Desenvolvedor Python / Analista de dados", "Analista de Dados", 1],
    ["Cientista de Dados", "Cientista de Dados | Machine Learning, NLP & IA Generativa", 1],
    ["12778250 - Cientista de Dados", "Cientista de Dados", 1],
    ["Estágio em Dados", "Estágio em Ciência de Dados", 1],
  ])("%s ≈ %s", (a, b, expected) => {
    expect(roleSimilarity(a, b)).toBe(expected);
  });

  it("cargos diferentes da mesma área não batem", () => {
    expect(roleSimilarity("Analista de dados", "Engenheiro de dados")).toBeLessThan(0.5);
    expect(roleSimilarity("Desenvolvedor Python / Analista de dados", "Engenheiro de dados")).toBeLessThan(0.5);
    expect(roleSimilarity("Analista de Suporte", "Analista de Dados")).toBeLessThan(0.5);
  });
});

describe("na dúvida, pergunta", () => {
  it("sem cargo na mensagem e duas vagas diferentes em andamento na empresa: não escolhe", () => {
    const board = [app("1", "Nuvem Pay", "Estágio em Dados"), app("2", "Nuvem Pay", "Estágio em Produto")];
    expect(findApplication("Nuvem Pay", null, board)).toEqual({ application: null, ambiguous: board });
  });

  it("sem cargo e uma só em andamento (a outra encerrada): fica com a em andamento", () => {
    const board = [app("1", "Nuvem Pay", "Estágio em Dados"), app("2", "Nuvem Pay", "Estágio em Produto", "reprovada")];
    expect(findApplication("Nuvem Pay", null, board).application?.id).toBe("1");
  });

  it("cards repetidos da mesma vaga não contam como dúvida: fica o mais recente", () => {
    expect(findApplication("Fcamara", null, BOARD.slice(0, 2)).application?.id).toBe("2");
  });
});

describe("entrevista com o RH que cita a técnica depois", () => {
  it("continua sendo com o RH", () => {
    const parsed = parseMessage({
      from: "Recrutamento Nuvem Pay <rh@nuvempay.com.br>",
      subject: "Convite para entrevista",
      body: "Queremos marcar uma entrevista com o RH nesta semana. Se der certo, a próxima etapa é a entrevista técnica com o time.",
      receivedOn: ON,
    });
    expect(parsed.kind).toBe("entrevista_rh");
  });
});
