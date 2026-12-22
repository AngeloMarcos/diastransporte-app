import { describe, expect, it } from "vitest";
import { focoDaFoto } from "./foco-foto";

describe("focoDaFoto", () => {
  it("reconhece a foto do banco e a do bundle com hash", () => {
    expect(focoDaFoto("/frota/frota-1.jpeg")).toBe("50% 68%");
    expect(focoDaFoto("/assets/frota-1-BmsSDns9.webp")).toBe("50% 68%");
    expect(focoDaFoto("https://www.diastransporte.site/frota/frota-6.jpeg")).toBe("50% 62%");
  });
  it("foto desconhecida ou vazia fica centralizada", () => {
    expect(focoDaFoto("/api/uploads/abc123.webp")).toBe("50% 50%");
    expect(focoDaFoto("/frota/frota-10.jpeg")).toBe("50% 50%");
    expect(focoDaFoto(null)).toBe("50% 50%");
    expect(focoDaFoto("")).toBe("50% 50%");
  });
  it("não confunde nome parecido no meio do caminho", () => {
    expect(focoDaFoto("/frota-1/outra.webp")).toBe("50% 50%");
  });
});
