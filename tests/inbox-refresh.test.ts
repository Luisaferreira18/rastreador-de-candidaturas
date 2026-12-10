import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "./support/fake-supabase";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/auth/session", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const { getCurrentUser } = await import("@/features/auth/session");
const { createClient } = await import("@/lib/supabase/server");
const { processInbox } = await import("@/features/inbox/actions");

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "eu@email.com", name: null, avatarUrl: null, isDemo: false };

const item = (id: string, extra: object) => ({
  id,
  user_id: USER.id,
  source: "email",
  status: "pendente",
  sender: null,
  subject: null,
  snippet: "",
  received_at: "2026-12-04T00:00:53Z",
  kind: "outro",
  suggested_stage: null,
  confidence: "baixa",
  company: null,
  role_title: null,
  platform: null,
  task_title: null,
  due_date: null,
  ...extra,
});

const privacy = item("aviso", { sender: "CI&T <no-reply@hire.lever.co>", subject: "[CI&T] - Personal Data Privacy" });
const lost = item("perdida", {
  status: "aplicada",
  sender: "LinkedIn <jobs-noreply@linkedin.com>",
  subject: "Ana, sua candidatura foi enviada à Arko",
  snippet: "Sua candidatura foi enviada à Arko Engenheiro de Software Arko Nova Lima, MG",
  kind: "confirmacao",
  suggested_stage: "enviada",
  confidence: "alta",
  platform: "linkedin",
});
const unknown = { ...lost, id: "sem-empresa", subject: "Candidatura enviada", snippet: "Sua candidatura foi enviada." };

describe("processInbox relê o que já estava guardado", () => {
  beforeEach(() => {
    vi.mocked(getCurrentUser).mockResolvedValue(USER);
  });

  it("ignora o aviso, recupera a confirmação perdida e cria a candidatura", async () => {
    const recovered = { ...lost, status: "pendente", company: "Arko", role_title: "Engenheiro de Software" };
    const fake = createFakeSupabase({
      "user_settings.select": { data: { auto_apply: true }, error: null },
      "inbox_items.select": [
        { data: [privacy], error: null },
        { data: [lost, unknown], error: null },
        { data: [recovered], error: null },
      ],
      "applications.select": { data: [], error: null },
      "applications.insert": { data: { id: "nova" }, error: null },
    });
    vi.mocked(createClient).mockResolvedValue(fake.client as never);

    const result = await processInbox();

    expect(result).toEqual({ ok: true, data: { applied: [{ summary: "Arko adicionada em Candidatura enviada", applicationId: "nova" }] } });
    const updates = fake.calls.filter((call) => call.table === "inbox_items" && call.operation === "update");
    const updateOf = (id: string) => updates.filter((call) => call.filters.some(([column, value]) => column === "id" && value === id));
    expect(updateOf("aviso")[0].payload).toMatchObject({ status: "ignorada" });
    expect(updateOf("perdida")[0].payload).toMatchObject({ status: "pendente", company: "Arko", role_title: "Engenheiro de Software" });
    // Continua sem empresa: fica como estava.
    expect(updateOf("sem-empresa")).toHaveLength(0);
    expect(fake.calls.find((call) => call.table === "applications" && call.operation === "insert")?.payload).toMatchObject({
      company: "Arko",
      role_title: "Engenheiro de Software",
      stage: "enviada",
      applied_at: "2026-12-03",
    });
  });

  it("com a automação desligada, não mexe em nada", async () => {
    const fake = createFakeSupabase({ "user_settings.select": { data: { auto_apply: false }, error: null } });
    vi.mocked(createClient).mockResolvedValue(fake.client as never);
    await processInbox();
    expect(fake.calls.filter((call) => call.operation !== "select")).toEqual([]);
  });
});
