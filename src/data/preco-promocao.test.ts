import { describe, expect, it } from "vitest";
import { precoFinal, type Rota } from "./rotas";

const base = {
  precoPequeno: 650,
  precoGrande: 900,
  precoPequenoNoite: 650,
  precoGrandeNoite: 950,
} as Rota;

describe("precoFinal com promoção do site", () => {
  it("promoção vale para carro pequeno de dia", () => {
    expect(precoFinal({ ...base, precoPromocao: 580 }, "pequeno", "dia")).toBe(580);
  });
  it("não muda a noite nem o carro grande (mesma regra da trigger 0021)", () => {
    const r = { ...base, precoPromocao: 580 };
    expect(precoFinal(r, "pequeno", "noite")).toBe(650);
    expect(precoFinal(r, "grande", "dia")).toBe(900);
  });
  it("sem promoção usa a tabela", () => {
    expect(precoFinal(base, "pequeno", "dia")).toBe(650);
  });
});
