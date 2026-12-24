import { describe, expect, it } from "vitest";
import { formatarData } from "./formatar-data";

describe("formatarData", () => {
  it("vira dia/mês/ano", () => {
    expect(formatarData("2026-09-20")).toBe("20/09/2026");
  });
  it("ignora hora no fim", () => {
    expect(formatarData("2026-01-02T00:00:00Z")).toBe("02/01/2026");
  });
  it("texto fora do formato volta igual", () => {
    expect(formatarData("a combinar")).toBe("a combinar");
  });
});
