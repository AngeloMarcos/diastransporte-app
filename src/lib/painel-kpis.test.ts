import { describe, expect, it } from "vitest";
import {
  diaEmMaranhao,
  filtrarPorPeriodo,
  inicioDoPeriodo,
  resumirPeriodo,
  serieDiaria,
  somarDias,
} from "./painel-kpis";

// 22/12/2026 às 14:00 em Maranhão (17:00 UTC)
const AGORA = new Date("2026-12-22T17:00:00Z");

const reserva = (created_at: string, status = "pendente", valor: number | null = 650) => ({
  created_at,
  status,
  valor,
});

describe("diaEmMaranhao", () => {
  it("usa o relógio de UTC-3, não o UTC", () => {
    // 01:30 UTC do dia 23 ainda é 22:30 do dia 22 em Maranhão
    expect(diaEmMaranhao("2026-12-23T01:30:00Z")).toBe("2026-12-22");
    expect(diaEmMaranhao("2026-12-23T03:00:00Z")).toBe("2026-12-23");
  });
});

describe("somarDias", () => {
  it("atravessa mês e ano", () => {
    expect(somarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(somarDias("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("inicioDoPeriodo", () => {
  it("calcula o primeiro dia de cada período", () => {
    expect(inicioDoPeriodo("hoje", "2026-12-22")).toBe("2026-12-22");
    expect(inicioDoPeriodo("7d", "2026-12-22")).toBe("2026-12-16");
    expect(inicioDoPeriodo("30d", "2026-12-22")).toBe("2026-11-23");
    expect(inicioDoPeriodo("mes", "2026-12-22")).toBe("2026-12-01");
    expect(inicioDoPeriodo("tudo", "2026-12-22")).toBeNull();
  });
});

describe("filtrarPorPeriodo", () => {
  const lista = [
    reserva("2026-12-22T12:00:00Z"), // hoje
    reserva("2026-12-22T02:00:00Z"), // 23:00 do dia 21 em Maranhão
    reserva("2026-12-16T15:00:00Z"), // 7 dias, inclusive
    reserva("2026-12-15T15:00:00Z"), // fora dos 7 dias
    reserva("2026-11-30T15:00:00Z"), // mês passado
  ];

  it("hoje conta só o dia de Maranhão", () => {
    expect(filtrarPorPeriodo(lista, "hoje", AGORA)).toHaveLength(1);
  });
  it("7 dias inclui hoje e os 6 anteriores", () => {
    expect(filtrarPorPeriodo(lista, "7d", AGORA)).toHaveLength(3);
  });
  it("este mês começa no dia 1", () => {
    expect(filtrarPorPeriodo(lista, "mes", AGORA)).toHaveLength(4);
  });
  it("tudo devolve a lista inteira", () => {
    expect(filtrarPorPeriodo(lista, "tudo", AGORA)).toHaveLength(5);
  });
});

describe("resumirPeriodo", () => {
  it("soma receita só de confirmados e concluídos", () => {
    const r = resumirPeriodo([
      reserva("2026-12-22T12:00:00Z", "pendente", 650),
      reserva("2026-12-22T12:00:00Z", "confirmado", 900),
      reserva("2026-12-22T12:00:00Z", "concluido", 450),
      reserva("2026-12-22T12:00:00Z", "cancelado", 1600),
      reserva("2026-12-22T12:00:00Z", "confirmado", null),
    ]);
    expect(r).toEqual({ total: 5, pendentes: 1, cancelados: 1, receitaConfirmada: 1350 });
  });
});

describe("serieDiaria", () => {
  it("preenche os dias vazios com zero e termina hoje", () => {
    const serie = serieDiaria(
      [
        reserva("2026-12-22T12:00:00Z"),
        reserva("2026-12-22T13:00:00Z"),
        reserva("2026-12-20T12:00:00Z"),
      ],
      "7d",
      AGORA,
    );
    expect(serie).toHaveLength(7);
    expect(serie[0]?.dia).toBe("2026-12-16");
    expect(serie[6]).toEqual({ dia: "2026-12-22", rotulo: "22/12", reservas: 2 });
    expect(serie[4]?.reservas).toBe(1);
  });
  it("hoje mostra a última semana; este mês, do dia 1 até hoje", () => {
    expect(serieDiaria([], "hoje", AGORA)).toHaveLength(7);
    expect(serieDiaria([], "mes", AGORA)).toHaveLength(22);
    expect(serieDiaria([], "tudo", AGORA)).toHaveLength(30);
  });
});
