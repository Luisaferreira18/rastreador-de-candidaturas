import { beforeEach, describe, expect, it, vi } from "vitest";
import { similarCounts, similarItems } from "@/features/inbox/batch";
import { createFakeSupabase } from "./support/fake-supabase";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/auth/session", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const { getCurrentUser } = await import("@/features/auth/session");
const { createClient } = await import("@/lib/supabase/server");
const { ignoreSimilarInboxItems } = await import("@/features/inbox/actions");

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
/** Caixa de entrada parecida com a real: vários avisos do mesmo remetente e do tipo "Outro". */
const PENDING = [
  { id: ID(1), sender: "Catho <sugestaovagas@catho.com.br>", kind: "outro" },
  { id: ID(2), sender: "Catho Vagas <SugestaoVagas@catho.com.br>", kind: "outro" },
  { id: ID(3), sender: "Catho <sugestaovagas@catho.com.br>", kind: "teste" },
  { id: ID(4), sender: "Nuvem Pay <noreply@gupy.io>", kind: "outro" },
  { id: ID(5), sender: "Stone <noreply@gupy.io>", kind: "entrevista_rh" },
];

describe("sugestões parecidas", () => {
  it("do mesmo remetente: pelo endereço, sem ligar para o nome e as maiúsculas", () => {
    expect(similarItems(PENDING[0], PENDING, "remetente")).toEqual([ID(1), ID(2), ID(3)]);
  });

  it("do mesmo tipo", () => {
    expect(similarItems(PENDING[0], PENDING, "tipo")).toEqual([ID(1), ID(2), ID(4)]);
  });

  it("endereço de plataforma (noreply@gupy.io) separa as empresas pelo nome", () => {
    expect(similarCounts(PENDING[4], PENDING)).toEqual({ remetente: 1, tipo: 1 });
    const again = { id: ID(7), sender: "Stone <noreply@gupy.io>", kind: "teste" };
    expect(similarItems(PENDING[4], [...PENDING, again], "remetente")).toEqual([ID(5), ID(7)]);
  });

  it("sem remetente, só a própria", () => {
    expect(similarItems({ id: ID(6), sender: null, kind: "outro" }, PENDING, "remetente")).toEqual([ID(6)]);
  });
});

describe("ignorar em lote", () => {
  beforeEach(() => {
    vi.mocked(getCurrentUser).mockResolvedValue({ id: "u1", email: "ana@exemplo.com", name: "Ana", avatarUrl: null, isDemo: false });
  });

  it("ignora as do mesmo remetente, só as pendentes da própria pessoa", async () => {
    const fake = createFakeSupabase({
      "inbox_items.select": { data: PENDING, error: null },
      "inbox_items.update": { data: [{ id: ID(1) }, { id: ID(2) }, { id: ID(3) }], error: null },
    });
    vi.mocked(createClient).mockResolvedValue(fake.client as never);

    expect(await ignoreSimilarInboxItems(ID(1), "remetente")).toEqual({ ok: true, data: { count: 3 } });
    const update = fake.calls.find((call) => call.operation === "update");
    expect(update).toMatchObject({ payload: { status: "ignorada", resolution: "Ignorada com as do mesmo remetente" } });
    expect(update?.filters).toEqual([
      ["id", [ID(1), ID(2), ID(3)]],
      ["user_id", "u1"],
      ["status", "pendente"],
    ]);
  });

  it("recusa critério desconhecido e sugestão já resolvida", async () => {
    const fake = createFakeSupabase({ "inbox_items.select": { data: PENDING, error: null } });
    vi.mocked(createClient).mockResolvedValue(fake.client as never);
    expect((await ignoreSimilarInboxItems(ID(1), "tudo" as never)).ok).toBe(false);
    expect(await ignoreSimilarInboxItems(ID(9), "tipo")).toMatchObject({ ok: false, error: "Essa sugestão já foi resolvida." });
  });
});
