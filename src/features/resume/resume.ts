/**
 * O currículo no banco: onde o arquivo fica e como o que foi lido vira linha
 * da tabela `resumes` (e volta).
 */

import { formatDate, timestampToISODate } from "@/lib/format";
import type { Json, Tables, TablesInsert } from "@/types/database";
import { z } from "zod";
import {
  COURSE_NAMES,
  LANGUAGE_LEVELS,
  type EducationStatus,
  type LanguageLevel,
  type ResumeExtraction,
  type ResumeLanguage,
} from "./extract";

export type Resume = Tables<"resumes">;

/** Resposta de POST /api/curriculo. */
export type ResumeUploadResponse = { status: "ok"; resume: Resume } | { status: "erro"; message: string };

/** Bucket privado do Storage. */
export const RESUME_BUCKET = "curriculos";
/** 4 MB: a Vercel aceita até 4,5 MB por requisição. */
export const MAX_RESUME_BYTES = 4 * 1024 * 1024;

export const DEMO_RESUME_MESSAGE =
  "Na demonstração, o envio de currículo fica desligado: a conta é compartilhada e qualquer visitante veria o arquivo.";

/** Um currículo por pessoa, sempre no mesmo lugar. */
export function resumePath(userId: string): string {
  return `${userId}/curriculo.pdf`;
}

/** Nome do arquivo para mostrar na tela (sem pastas, no máximo 200 caracteres). */
export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop()?.trim() || "curriculo.pdf";
  return base.slice(0, 200);
}

/** "cv-dados.pdf (versão de 05/12/2026)": a data separa dois arquivos com o mesmo nome. */
export function resumeVersionLabel(resume: Pick<Resume, "file_name" | "uploaded_at">): string {
  return `${resume.file_name.slice(0, 170)} (versão de ${formatDate(timestampToISODate(resume.uploaded_at))})`;
}

export function toResumeRow(
  userId: string,
  file: { name: string; size: number },
  extraction: ResumeExtraction,
): TablesInsert<"resumes"> {
  return {
    user_id: userId,
    file_path: resumePath(userId),
    file_name: cleanFileName(file.name),
    file_size: file.size,
    skills: extraction.skills,
    languages: extraction.languages as unknown as Json,
    course: extraction.course,
    education_status: extraction.educationStatus,
    graduation_year: extraction.graduationYear,
    graduation_month: extraction.graduationMonth,
    current_period: extraction.currentPeriod,
    experience_months: extraction.experienceMonths,
    city: extraction.city?.slice(0, 80) ?? null,
    state: extraction.state,
    suggested_roles: extraction.roles,
    suggested_job_types: extraction.jobTypes,
    uploaded_at: new Date().toISOString(),
  };
}

/** A pessoa corrige o que foi lido da formação (a busca depende disso). */
export const educationFormSchema = z.object({
  course: z.string().refine((value) => COURSE_NAMES.includes(value)).nullable(),
  status: z.enum(["cursando", "concluido"], { error: "Escolha a situação do curso." }),
  graduationYear: z
    .number({ error: "Informe o ano com 4 dígitos." })
    .int("Informe o ano com 4 dígitos.")
    .min(1950, "Informe o ano com 4 dígitos.")
    .max(2100, "Informe o ano com 4 dígitos.")
    .nullable(),
  graduationMonth: z
    .number({ error: "Escolha o mês da formatura." })
    .int("Escolha o mês da formatura.")
    .min(1, "Escolha o mês da formatura.")
    .max(12, "Escolha o mês da formatura.")
    .nullable()
    .default(null),
  currentPeriod: z
    .number({ error: "Informe o período com um número." })
    .int("Informe o período com um número.")
    .min(1, "Informe o período com um número de 1 a 20.")
    .max(20, "Informe o período com um número de 1 a 20.")
    .nullable()
    .default(null),
  experienceMonths: z
    .number({ error: "Informe a experiência em meses." })
    .int("Informe a experiência em meses.")
    .min(0, "Informe a experiência em meses.")
    .max(1200, "Informe a experiência em meses.")
    .nullable(),
});

/** Mês e período são opcionais para quem chama (valem null). */
export type EducationFormValues = z.input<typeof educationFormSchema>;

export function parseEducationStatus(value: string | null): EducationStatus | null {
  return value === "cursando" || value === "concluido" ? value : null;
}

/** Lê a coluna `languages` com tolerância a formatos inesperados. */
export function parseLanguages(value: Json): ResumeLanguage[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const { name, level } = item as Record<string, unknown>;
    if (typeof name !== "string" || !name) return [];
    const known = LANGUAGE_LEVELS.includes(level as LanguageLevel) ? (level as LanguageLevel) : null;
    return [{ name, level: known }];
  });
}
