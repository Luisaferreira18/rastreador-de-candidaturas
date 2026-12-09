import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "./support/fake-supabase";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/auth/session", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const { getCurrentUser } = await import("@/features/auth/session");
const { createClient } = await import("@/lib/supabase/server");
const { duplicateApplication, registerCurrentResume } = await import("@/features/applications/actions");
const { resumeVersionLabel } = await import("@/features/resume/resume");

const USER = { id: "11111111-1111-4111-8111-111111111111", email: null, name: null, avatarUrl: null, isDemo: false };
const APPLICATION = "22222222-2222-4222-8222-222222222222";

function useDatabase(responses: Parameters<typeof createFakeSupabase>[0]) {
  const db = createFakeSupabase(responses);
  vi.mocked(createClient).mockResolvedValue(db.client as never);
  return db;
}

describe("versão do currículo enviada", () => {
  beforeEach(() => vi.mocked(getCurrentUser).mockResolvedValue(USER as never));

  it("nome do arquivo e data no fuso do Brasil, sem passar do limite do banco", () => {
    // 01h em UTC ainda é o dia 4 em São Paulo.
    expect(resumeVersionLabel({ file_name: "cv-dados.pdf", uploaded_at: "2026-12-05T01:00:00Z" })).toBe("cv-dados.pdf (versão de 04/12/2026)");
    expect(resumeVersionLabel({ file_name: "x".repeat(200), uploaded_at: "2026-12-05T12:00:00Z" }).length).toBeLessThanOrEqual(200);
  });

  it("registra o currículo atual só na candidatura da própria pessoa", async () => {
    const db = useDatabase({
      "resumes.select": { data: { file_name: "cv-dados.pdf", uploaded_at: "2026-12-05T12:00:00Z" }, error: null },
      "applications.update": { data: { id: APPLICATION }, error: null },
    });
    expect((await registerCurrentResume(APPLICATION)).ok).toBe(true);
    const update = db.calls.find((call) => call.operation === "update")!;
    expect(update.payload).toEqual({ resume_version: "cv-dados.pdf (versão de 05/12/2026)" });
    expect(update.filters).toEqual(expect.arrayContaining([["id", APPLICATION], ["user_id", USER.id]]));
  });

  it("sem currículo no app, explica e não grava", async () => {
    const db = useDatabase({});
    expect(await registerCurrentResume(APPLICATION)).toMatchObject({ ok: false, error: expect.stringContaining("Não há currículo no app") });
    expect(db.calls.some((call) => call.operation === "update")).toBe(false);
  });

  it("a cópia de uma candidatura não leva o currículo enviado", async () => {
    const db = useDatabase({
      "applications.select": { data: { company: "Nuvem Pay", role_title: "Dados", resume_version: "cv-dados.pdf" }, error: null },
      "applications.insert": { data: { id: APPLICATION }, error: null },
    });
    expect((await duplicateApplication(APPLICATION)).ok).toBe(true);
    expect(db.calls.find((call) => call.operation === "insert")!.payload).not.toHaveProperty("resume_version");
  });
});
