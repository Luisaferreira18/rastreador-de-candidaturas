/**
 * Banco de respostas para formulários: perguntas que se repetem, a validação e
 * a troca de {empresa} e {cargo} na hora de copiar.
 */
import { z } from "zod";
import type { Tables } from "@/types/database";

export type FormAnswer = Tables<"form_answers">;

/** Perguntas comuns. Só viram resposta guardada quando a pessoa escreve a dela. */
export const COMMON_QUESTIONS: { question: string; hint: string }[] = [
  { question: "Pretensão salarial", hint: "Ex.: R$ 2.000 a R$ 2.500 por mês, a combinar conforme os benefícios." },
  { question: "Disponibilidade", hint: "Ex.: início imediato, 6 horas por dia, de segunda a sexta, das 8h às 14h." },
  { question: "Nível de inglês", hint: "Ex.: intermediário: leio documentação técnica e converso sobre o dia a dia." },
  { question: "Por que essa vaga?", hint: "Ex.: quero trabalhar como {cargo} na {empresa} porque..." },
  { question: "Como soube da vaga?", hint: "Ex.: pela página de carreiras da {empresa}." },
];

const digitsOf = (text: string) => text.replace(/\D/g, "");

function isValidCpf(digits: string): boolean {
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  const check = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i++) sum += Number(digits[i]) * (length + 1 - i);
    return ((sum * 10) % 11) % 10;
  };
  return check(9) === Number(digits[9]) && check(10) === Number(digits[10]);
}

function isValidCard(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19 || !/^[3-6]/.test(digits)) return false;
  let sum = 0;
  [...digits].reverse().forEach((char, index) => {
    const value = Number(char) * (index % 2 === 1 ? 2 : 1);
    sum += value > 9 ? value - 9 : value;
  });
  return sum % 10 === 0;
}

/** O app não guarda CPF nem cartão: confere os dígitos, para não confundir com telefone ou salário. */
export function findForbiddenNumber(text: string): "CPF" | "cartão" | null {
  const cpfs = text.match(/(?<!\d)\d{3}[.\s]?\d{3}[.\s]?\d{3}[-\s]?\d{2}(?!\d)/g) ?? [];
  if (cpfs.some((match) => isValidCpf(digitsOf(match)))) return "CPF";
  const cards = text.match(/(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)/g) ?? [];
  if (cards.some((match) => isValidCard(digitsOf(match)))) return "cartão";
  return null;
}

function refuseForbiddenNumber(value: string, ctx: z.RefinementCtx) {
  const found = findForbiddenNumber(value);
  if (found) {
    ctx.addIssue({ code: "custom", message: `Parece haver um número de ${found} aqui. Por segurança, o app não guarda esse dado.` });
  }
}

export const answerFormSchema = z.object({
  question: z
    .string()
    .trim()
    .min(1, "Escreva a pergunta.")
    .max(200, "Use no máximo 200 caracteres.")
    .superRefine(refuseForbiddenNumber),
  answer: z
    .string()
    .trim()
    .min(1, "Escreva a resposta.")
    .max(4000, "Use no máximo 4.000 caracteres.")
    .superRefine(refuseForbiddenNumber),
});

export type AnswerFormValues = z.infer<typeof answerFormSchema>;

/** Troca {empresa} e {cargo} pelos dados da candidatura. */
export function fillAnswer(answer: string, application: { company: string; role: string }): string {
  return answer
    .replace(/\{\s*empresa\s*\}/gi, () => application.company)
    .replace(/\{\s*cargo\s*\}/gi, () => application.role);
}

export function hasPlaceholder(answer: string): boolean {
  return /\{\s*(?:empresa|cargo)\s*\}/i.test(answer);
}

const questionKey = (question: string) =>
  question
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** As perguntas comuns que a pessoa ainda não respondeu. */
export function unansweredQuestions(answers: Pick<FormAnswer, "question">[]) {
  const answered = new Set(answers.map((item) => questionKey(item.question)));
  return COMMON_QUESTIONS.filter((item) => !answered.has(questionKey(item.question)));
}
