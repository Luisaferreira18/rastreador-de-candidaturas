import { beforeEach, describe, expect, it, vi } from "vitest";
import { answerFormSchema, COMMON_QUESTIONS, fillAnswer, findForbiddenNumber, hasPlaceholder, unansweredQuestions } from "@/features/answers/answers";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/auth/session", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const { getCurrentUser } = await import("@/features/auth/session");
const { createClient } = await import("@/lib/supabase/server");
const { saveAnswer } = await import("@/features/answers/actions");

describe("banco de respostas", () => {
  it("troca {empresa} e {cargo}, sem interpretar cifrão do nome", () => {
    const text = "Quero ser {cargo} na {Empresa}. A { empresa } é referência.";
    expect(fillAnswer(text, { company: "A$$ & Cia", role: "Analista" })).toBe("Quero ser Analista na A$$ & Cia. A A$$ & Cia é referência.");
    expect(hasPlaceholder(text)).toBe(true);
    expect(hasPlaceholder("Início imediato")).toBe(false);
  });

  it("oferece só as perguntas comuns sem resposta, sem ligar para acento e pontuação", () => {
    expect(unansweredQuestions([])).toHaveLength(COMMON_QUESTIONS.length);
    const left = unansweredQuestions([{ question: "pretensao salarial" }, { question: "Por que essa vaga" }]).map((item) => item.question);
    expect(left).toEqual(["Disponibilidade", "Nível de inglês", "Como soube da vaga?"]);
  });

  it("recusa CPF e cartão, e aceita telefone, salário e datas", () => {
    expect(findForbiddenNumber("Meu CPF é 529.982.247-25")).toBe("CPF");
    expect(findForbiddenNumber("52998224725")).toBe("CPF");
    expect(findForbiddenNumber("4111 1111 1111 1111")).toBe("cartão");
    for (const text of ["(31) 98765-4321", "R$ 2.000 a R$ 2.500", "De 01/02/2027 a 30/06/2027", "111.111.111-11", "Nota 1234567890123"]) {
      expect(findForbiddenNumber(text), text).toBeNull();
    }
    const result = answerFormSchema.safeParse({ question: "Documento", answer: "529.982.247-25" });
    expect(result.error?.issues[0].message).toContain("CPF");
  });
});

describe("salvar resposta", () => {
  const USER = { id: "11111111-1111-4111-8111-111111111111", email: null, name: null, avatarUrl: null, isDemo: false };
  const insert = vi.fn();

  beforeEach(() => {
    insert.mockReset();
    vi.mocked(getCurrentUser).mockResolvedValue(USER as never);
    vi.mocked(createClient).mockResolvedValue({ from: () => ({ insert }) } as never);
  });

  it("grava para a pessoa logada", async () => {
    insert.mockReturnValue({ select: async () => ({ data: [{ id: "x" }], error: null }) });
    expect((await saveAnswer(null, { question: " Disponibilidade ", answer: "Imediata" })).ok).toBe(true);
    expect(insert).toHaveBeenCalledWith({ question: "Disponibilidade", answer: "Imediata", user_id: USER.id });
  });

  it("avisa quando a pergunta já tem resposta", async () => {
    insert.mockReturnValue({ select: async () => ({ data: null, error: { code: "23505" } }) });
    expect(await saveAnswer(null, { question: "Disponibilidade", answer: "Imediata" })).toMatchObject({
      ok: false,
      fieldErrors: { question: "Você já tem uma resposta para essa pergunta." },
    });
  });

  it("não chega ao banco com CPF, sem sessão ou com id inválido", async () => {
    expect((await saveAnswer(null, { question: "CPF", answer: "529.982.247-25" })).ok).toBe(false);
    expect((await saveAnswer("abc", { question: "a", answer: "b" })).ok).toBe(false);
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    expect((await saveAnswer(null, { question: "a", answer: "b" })).ok).toBe(false);
    expect(insert).not.toHaveBeenCalled();
  });
});
