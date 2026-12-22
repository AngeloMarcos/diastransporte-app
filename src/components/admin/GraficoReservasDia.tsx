import { cn } from "@/lib/utils";
import { PERIODOS_PAINEL, type PeriodoPainel, type PontoSerie } from "@/lib/painel-kpis";

/** Botões de período da Visão geral (Hoje, 7 dias, 30 dias, Este mês, Tudo). */
export function SeletorPeriodo({
  valor,
  onChange,
}: {
  valor: PeriodoPainel;
  onChange: (p: PeriodoPainel) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Período dos números"
      className="inline-flex flex-wrap gap-1 rounded-lg border border-border bg-card p-1"
    >
      {PERIODOS_PAINEL.map((p) => (
        <button
          key={p.id}
          type="button"
          role="radio"
          aria-checked={valor === p.id}
          onClick={() => onChange(p.id)}
          className={cn(
            "h-9 rounded-md px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            valor === p.id
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

/** Barras de reservas recebidas por dia. Sem biblioteca de gráfico: são
 * no máximo 30 barras, e CSS puro mantém o painel leve. Para leitor de tela,
 * o mesmo dado vai numa tabela escondida. */
export function GraficoReservasDia({ serie }: { serie: PontoSerie[] }) {
  const maximo = Math.max(1, ...serie.map((p) => p.reservas));
  const total = serie.reduce((s, p) => s + p.reservas, 0);
  const primeiro = serie[0];
  const ultimo = serie[serie.length - 1];
  // Com 30 barras, mostra o rótulo de 5 em 5 dias (e sempre o último).
  const passoRotulo = serie.length > 10 ? 5 : 1;

  return (
    <div>
      <div className="flex h-40 items-end gap-[3px]" aria-hidden>
        {serie.map((p, i) => (
          <div
            key={p.dia}
            className="group relative flex h-full min-w-0 flex-1 flex-col justify-end"
          >
            <div className="relative flex min-h-0 flex-1 items-end">
              <div
                className={cn(
                  "w-full rounded-t-sm transition-colors",
                  p.reservas > 0 ? "bg-primary/80 group-hover:bg-primary" : "bg-muted",
                )}
                style={{ height: p.reservas > 0 ? `${(p.reservas / maximo) * 100}%` : "2px" }}
                title={`${p.rotulo}: ${p.reservas} reserva(s)`}
              />
            </div>
            {p.reservas > 0 && serie.length <= 10 && (
              <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[11px] text-muted-foreground">
                {p.reservas}
              </span>
            )}
            <span
              className={cn(
                "mt-1 h-4 truncate text-center text-[10px] text-muted-foreground",
                i % passoRotulo !== 0 && i !== serie.length - 1 && "invisible",
              )}
            >
              {p.rotulo}
            </span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>
          Reservas recebidas por dia
          {primeiro && ultimo ? `, de ${primeiro.rotulo} a ${ultimo.rotulo}` : ""}: {total} no total
        </caption>
        <thead>
          <tr>
            <th scope="col">Dia</th>
            <th scope="col">Reservas</th>
          </tr>
        </thead>
        <tbody>
          {serie.map((p) => (
            <tr key={p.dia}>
              <td>{p.rotulo}</td>
              <td>{p.reservas}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
