"use server";

import { getCurrentUser } from "@/features/auth/session";
import { importJob, ImportError, type ImportedJob } from "@/features/job-search/import-link";
import { fetchPage } from "@/features/job-search/sources/http";
import { failure, success, type ActionResult } from "@/lib/action-result";

/** Lê a vaga do link colado e devolve os campos do formulário. Não grava nada. */
export async function importJobFromLink(link: string): Promise<ActionResult<ImportedJob>> {
  if (typeof link !== "string" || !link.trim() || link.length > 2048) return failure("Cole o endereço completo da vaga.");
  // Só quem tem conta usa: o servidor acessa outro site a pedido da pessoa.
  if (!(await getCurrentUser())) return failure("Sua sessão expirou. Entre novamente para continuar.");
  try {
    return success(await importJob(link, fetchPage));
  } catch (error) {
    if (error instanceof ImportError) return failure(error.message);
    console.error("[importar vaga]", error);
    return failure("Não foi possível ler essa vaga. Preencha os campos à mão.");
  }
}
