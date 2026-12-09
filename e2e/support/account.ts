import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, type Page } from "@playwright/test";
import type { Database } from "@/types/database";

/** Cliente administrativo do Supabase local (o playwright.config.ts recusa qualquer outro banco). */
export function adminClient(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Rode com npm run test:e2e: faltam as chaves do Supabase local.");
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Uma conta comum, nova a cada teste, já com o e-mail confirmado. */
export async function createAccount(admin: SupabaseClient<Database>) {
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@exemplo.com`;
  const password = `senha-${Math.random().toString(36).slice(2)}-E2E`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("Não criou a conta de teste.");
  return { id: data.user.id, email, password };
}

export async function signIn(page: Page, account: { email: string; password: string }) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(account.email);
  await page.getByLabel("Senha", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL("**/painel");
  await expect(page.getByRole("heading", { name: "Painel", exact: true })).toBeVisible();
}

/** Print para o PR: fica em test-results/prints, que o CI guarda como artefato. */
export async function print(page: Page, name: string) {
  // As animações vão direto para o fim: sem menu meio transparente nem cor no meio da troca.
  await page.screenshot({ path: `test-results/prints/${name}.png`, fullPage: false, animations: "disabled" });
}
