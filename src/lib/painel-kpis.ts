// Números da Visão geral do painel por período (auditoria do site, item 10:
// "filtro de período nos KPIs e um gráfico simples de agendamentos por dia").
// O período conta pela data em que a reserva CHEGOU (created_at), no relógio
// de Maranhão (UTC-3) — mesma regra de fuso-maranhao.ts. Lógica pura, sem
// import de servidor, para poder testar sem banco.

export type PeriodoPainel = "hoje" | "7d" | "30d" | "mes" | "tudo";

export const PERIODOS_PAINEL: { id: PeriodoPainel; label: string }[] = [
  { id: "hoje", label: "Hoje" },
  { id: "7d", label: "7 dias" },
  { id: "30d", label: "30 dias" },
  { id: "mes", label: "Este mês" },
  { id: "tudo", label: "Tudo" },
];

const TRES_HORAS = 3 * 60 * 60 * 1000;
const UM_DIA = 24 * 60 * 60 * 1000;

/** Dia (AAAA-MM-DD) de um instante, no relógio de Maranhão. */
export function diaEmMaranhao(instante: string | Date): string {
  const t = typeof instante === "string" ? Date.parse(instante) : instante.getTime();
  return new Date(t - TRES_HORAS).toISOString().slice(0, 10);
}

/** Soma (ou subtrai) dias de uma data AAAA-MM-DD. */
export function somarDias(dia: string, n: number): string {
  return new Date(Date.parse(`${dia}T00:00:00Z`) + n * UM_DIA).toISOString().slice(0, 10);
}

/** Primeiro dia (inclusive) do período; null = sem limite. */
export function inicioDoPeriodo(periodo: PeriodoPainel, hoje: string): string | null {
  switch (periodo) {
    case "hoje":
      return hoje;
    case "7d":
      return somarDias(hoje, -6);
    case "30d":
      return somarDias(hoje, -29);
    case "mes":
      return `${hoje.slice(0, 7)}-01`;
    case "tudo":
      return null;
  }
}

export function filtrarPorPeriodo<T extends { created_at: string }>(
  lista: readonly T[],
  periodo: PeriodoPainel,
  agora: Date = new Date(),
): T[] {
  const hoje = diaEmMaranhao(agora);
  const inicio = inicioDoPeriodo(periodo, hoje);
  if (inicio === null) return [...lista];
  return lista.filter((item) => {
    const dia = diaEmMaranhao(item.created_at);
    return dia >= inicio && dia <= hoje;
  });
}

type ItemKpi = { created_at: string; status: string; valor: number | null };

export type ResumoPainel = {
  total: number;
  pendentes: number;
  cancelados: number;
  receitaConfirmada: number;
};

export function resumirPeriodo(lista: readonly ItemKpi[]): ResumoPainel {
  let pendentes = 0;
  let cancelados = 0;
  let receitaConfirmada = 0;
  for (const a of lista) {
    if (a.status === "pendente") pendentes += 1;
    if (a.status === "cancelado") cancelados += 1;
    if (a.status === "confirmado" || a.status === "concluido") receitaConfirmada += a.valor ?? 0;
  }
  return { total: lista.length, pendentes, cancelados, receitaConfirmada };
}

export type PontoSerie = {
  /** AAAA-MM-DD */
  dia: string;
  /** DD/MM, para o eixo do gráfico */
  rotulo: string;
  reservas: number;
};

/** Quantos dias o gráfico mostra: no mínimo uma semana, no máximo 30 dias. */
function diasDoGrafico(periodo: PeriodoPainel, hoje: string): number {
  switch (periodo) {
    case "hoje":
    case "7d":
      return 7;
    case "mes":
      return Math.max(7, Number(hoje.slice(8, 10)));
    case "30d":
    case "tudo":
      return 30;
  }
}

/** Reservas recebidas por dia, com os dias sem reserva em zero. */
export function serieDiaria(
  lista: readonly { created_at: string }[],
  periodo: PeriodoPainel,
  agora: Date = new Date(),
): PontoSerie[] {
  const hoje = diaEmMaranhao(agora);
  const n = diasDoGrafico(periodo, hoje);
  const primeiro = somarDias(hoje, -(n - 1));
  const contagem = new Map<string, number>();
  for (const item of lista) {
    const dia = diaEmMaranhao(item.created_at);
    if (dia >= primeiro && dia <= hoje) contagem.set(dia, (contagem.get(dia) ?? 0) + 1);
  }
  const serie: PontoSerie[] = [];
  for (let i = 0; i < n; i += 1) {
    const dia = somarDias(primeiro, i);
    serie.push({
      dia,
      rotulo: `${dia.slice(8, 10)}/${dia.slice(5, 7)}`,
      reservas: contagem.get(dia) ?? 0,
    });
  }
  return serie;
}
