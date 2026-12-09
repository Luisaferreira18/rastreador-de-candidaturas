import { expect, test } from "@playwright/test";
import { adminClient, createAccount, print, signIn } from "./support/account";

/**
 * Vagas sugeridas com uma conta comum: vaga encerrada fora de "Novas", aviso de
 * experiência não somada e o atalho para corrigir com mês e período.
 */
test("vagas encerradas, aviso de experiência e correção do currículo", async ({ page }) => {
  const admin = adminClient();
  const account = await createAccount(admin);
  const userId = account.id;

  const profile = await admin.from("job_profiles").insert({
    user_id: userId,
    roles: ["Estágio em Tecnologia"],
    job_types: ["estagio"],
    work_models: ["remoto", "hibrido", "presencial"],
    // Sem busca automática: o teste não depende das fontes reais.
    auto_search: false,
    last_run_at: new Date().toISOString(),
  });
  expect(profile.error).toBeNull();

  const resume = await admin.from("resumes").insert({
    user_id: userId,
    file_path: `${userId}/curriculo.pdf`,
    file_name: "curriculo.pdf",
    file_size: 1000,
    course: "Sistemas de Informação",
    education_status: "cursando",
    graduation_year: 2027,
    experience_months: null,
  });
  expect(resume.error).toBeNull();

  // Alertas do LinkedIn não são conferidos na fonte: o teste não depende da rede.
  const leads = await admin.from("job_leads").insert([
    {
      user_id: userId,
      source: "linkedin",
      external_id: "4012345678",
      company: "Nuvem Pay",
      title: "Estágio em Tecnologia",
      url: "https://www.linkedin.com/jobs/view/4012345678/",
      score: 90,
    },
    {
      user_id: userId,
      source: "linkedin",
      external_id: "4012345679",
      company: "Banco Exemplo",
      title: "Estágio em Tecnologia e Dados",
      url: "https://www.linkedin.com/jobs/view/4012345679/",
      score: 85,
      closed_at: new Date().toISOString(),
      closed_reason: "fonte",
    },
  ]);
  expect(leads.error).toBeNull();

  await signIn(page, account);
  await page.goto("/vagas");

  // A encerrada sai de "Novas" e fica na aba própria, com o motivo.
  await expect(page.getByRole("tab", { name: /Novas\s*1/ })).toBeVisible();
  await expect(page.getByText("Nuvem Pay")).toBeVisible();
  await expect(page.getByText("Banco Exemplo")).toBeHidden();
  await expect(page.getByText("Não conseguimos somar a sua experiência do currículo.")).toBeVisible();
  await print(page, "vagas-aviso-experiencia");

  await page.getByRole("tab", { name: /Encerradas\s*1/ }).click();
  await expect(page.getByText("Banco Exemplo")).toBeVisible();
  await expect(page.getByText("Encerrada: a vaga saiu do ar")).toBeVisible();
  await expect(page.getByRole("button", { name: "Adicionar ao quadro" })).toBeHidden();
  await print(page, "vagas-encerradas");

  // O atalho abre o perfil com a correção já aberta.
  await page.getByRole("tab", { name: /Novas/ }).click();
  await page.getByRole("link", { name: "Corrigir" }).click();
  await page.waitForURL("**/vagas/perfil?corrigir=formacao*");
  await page.getByLabel("Mês de formatura").click();
  await page.getByRole("option", { name: "jul", exact: true }).click();
  await page.getByLabel("Período atual").fill("7");
  await page.getByLabel(/Experiência profissional, em meses/).fill("11");
  await print(page, "perfil-corrigir-formacao");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();

  await expect(page.getByText(/cursando, 7º período \(formatura prevista para jul\/2027\)/)).toBeVisible();
  await expect(page.getByText("11 meses")).toBeVisible();

  // Com a experiência somada, o aviso some da página de vagas.
  await page.goto("/vagas");
  await expect(page.getByText("Nuvem Pay")).toBeVisible();
  await expect(page.getByText("Não conseguimos somar a sua experiência do currículo.")).toBeHidden();

  const saved = await admin.from("resumes").select("graduation_month, current_period, experience_months").eq("user_id", userId).single();
  expect(saved.data).toEqual({ graduation_month: 7, current_period: 7, experience_months: 11 });
});
