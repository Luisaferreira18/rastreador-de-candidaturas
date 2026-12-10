import { describe, expect, it } from "vitest";
import { isBrazilLocation } from "@/features/job-search/brazil";
import { detectSeniority } from "@/features/job-search/classify";

describe("vagas que passavam pelo filtro em dez/2026", () => {
  it.each(["Master Backend Developer", "Master Full-Stack Engineer", "Master Node.js Developer", "Master Data Developer"])(
    "%s é nível sênior",
    (title) => expect(detectSeniority(title)).toBe("senior"),
  );

  it.each(["Scrum Master", "Analista de Master Data", "Master Matriz Analista", "Master Backend Developer Jr"])(
    "%s não é",
    (title) => expect(detectSeniority(title)).not.toBe("senior"),
  );

  it("Coreia do Sul não é Brasil", () => {
    expect(isBrazilLocation("Seoul, South Korea")).toBe(false);
    expect(isBrazilLocation("Belo Horizonte, MG")).toBe(true);
    expect(isBrazilLocation("Remote")).toBeNull();
  });
});
