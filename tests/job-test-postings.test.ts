import { describe, expect, it } from "vitest";
import { testPostingReason } from "@/features/job-search/test-postings";

describe("anúncios de teste", () => {
  it("caso real: \"Assistente de Dados (NOME DA PESSOA)\", empresa \"Teste\" (nome trocado)", () => {
    expect(testPostingReason({ company: "Teste", title: "Assistente de Dados (MARIANA COSTA LIMA)" })).toBe("Anúncio de teste");
    // Mesmo com outra empresa, o nome entre parênteses já basta.
    expect(testPostingReason({ company: "Empresa X", title: "Assistente de Dados (MARIANA COSTA LIMA)" })).toBe(
      "Anúncio com nome de pessoa no título",
    );
    expect(testPostingReason({ company: "Empresa X", title: "Analista de BI (Joao Pedro Alves)" })).toBe(
      "Anúncio com nome de pessoa no título",
    );
  });

  it.each([
    ["TESTE", "Analista de Dados"],
    ["Test", "Data Analyst"],
    ["Empresa Teste", "Estágio em TI"],
    ["Teste Gupy", "Desenvolvedor"],
    ["Stone", "VAGA TESTE"],
    ["Stone", "Vaga de teste - não se candidate"],
    ["Stone", "[TESTE] Analista de Sistemas"],
    ["Stone", "Teste 2"],
  ])("sai: %s | %s", (company, title) => {
    expect(testPostingReason({ company, title })).toBe("Anúncio de teste");
  });

  it.each([
    "Analista de Testes",
    "QA Tester Júnior",
    "Estágio em Teste de Software",
    "Analista de Qualidade (Quality Assurance / Analista de Testes)",
    // Parênteses reais de títulos da Gupy (dez/2026)
    "Analista de Atendimento ( CAMPO GRANDE - RIO DE JANEIRO/RJ)",
    "Assistente Administrativo (Vaga exclusiva para pessoas com deficiência)",
    "Analista Financeiro (Pessoa com Deficiência)",
    "Vendedor (Santo André, SP)",
    "Professor (Pueri Domus - São Paulo/SP)",
    "Desenvolvedor (Java e AWS)",
    "Estagiário (Engenheiro de Dados)",
    "Auxiliar (Castertech, JOST, Master e Suspensys)",
    "Analista Comercial (Ribeirão Preto)",
    "Atendente (Presencial/BH)",
    "Recepcionista (Vitória Shopping)",
    "Analista (Banco de Talentos)",
  ])("fica: %s", (title) => {
    expect(testPostingReason({ company: "Empresa Real", title })).toBeNull();
  });

  it("empresa de verdade com \"test\" no nome continua", () => {
    expect(testPostingReason({ company: "Testes & Cia Laboratórios", title: "Analista de Dados" })).toBeNull();
    expect(testPostingReason({ company: "TestBank", title: "Analista de Dados" })).toBeNull();
  });
});
