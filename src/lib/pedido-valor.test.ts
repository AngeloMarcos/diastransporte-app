import { describe, expect, it } from "vitest";
import { cidadeDaRota, lerPassageiros, lerValorReais, valorDaTabela } from "./pedido-valor";

const rota = {
  origem: "São Luís",
  destino: "Barreirinhas",
  preco_pequeno: 650,
  preco_grande: 900,
  preco_pequeno_noite: null,
  preco_grande_noite: 950,
};

describe("lerValorReais", () => {
  it("aceita os formatos comuns de reais", () => {
    expect(lerValorReais("650")).toBe(650);
    expect(lerValorReais("1.600")).toBe(1600);
    expect(lerValorReais("1600,00")).toBe(1600);
    expect(lerValorReais("1.600,50")).toBe(1601);
    expect(lerValorReais("R$ 950")).toBe(950);
  });
  it("vazio é null e texto é inválido", () => {
    expect(lerValorReais("")).toBeNull();
    expect(lerValorReais("  ")).toBeNull();
    expect(lerValorReais("abc")).toBe("invalido");
    expect(lerValorReais("-50")).toBe("invalido");
  });
});

describe("lerPassageiros", () => {
  it("aceita de 1 a 60", () => {
    expect(lerPassageiros("4")).toBe(4);
    expect(lerPassageiros("")).toBeNull();
    expect(lerPassageiros("0")).toBe("invalido");
    expect(lerPassageiros("61")).toBe("invalido");
    expect(lerPassageiros("2,5")).toBe("invalido");
  });
});

describe("valorDaTabela", () => {
  it("usa a tarifa do dia ou da noite pelo horário", () => {
    expect(valorDaTabela(rota, { carroGrande: true, dataHora: "2026-12-30T10:00" })).toBe(900);
    expect(valorDaTabela(rota, { carroGrande: true, dataHora: "2026-12-30T22:00" })).toBe(950);
    expect(valorDaTabela(rota, { carroGrande: true, dataHora: "2026-12-30T04:59" })).toBe(950);
    expect(valorDaTabela(rota, { carroGrande: true, dataHora: "2026-12-30T05:00" })).toBe(900);
  });
  it("sem preço de noite, cai no do dia; sem carro grande, null", () => {
    expect(valorDaTabela(rota, { carroGrande: false, dataHora: "2026-12-30T22:00" })).toBe(650);
    expect(
      valorDaTabela(
        { ...rota, preco_grande: null, preco_grande_noite: null },
        {
          carroGrande: true,
          dataHora: "2026-12-30T10:00",
        },
      ),
    ).toBeNull();
  });
});

describe("cidadeDaRota", () => {
  it("é o lado que não é São Luís", () => {
    expect(cidadeDaRota(rota)).toBe("Barreirinhas");
    expect(cidadeDaRota({ origem: "Barreirinhas", destino: "São Luís" })).toBe("Barreirinhas");
    expect(cidadeDaRota({ origem: "Barreirinhas", destino: "Jericoacoara" })).toBe("Barreirinhas");
  });
});
