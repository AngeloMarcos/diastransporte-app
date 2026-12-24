import { Link } from "@tanstack/react-router";
import { ArrowRight, Clock, MapPin } from "lucide-react";
import { formatBRL, type Rota } from "@/data/rotas";
import { Button } from "@/components/ui/button";
import { focoDaFoto } from "@/lib/foco-foto";

export function RotaCard({
  rota,
  carro = "pequeno",
}: {
  rota: Rota;
  carro?: "pequeno" | "grande";
}) {
  // Auditoria do site: com o filtro "Carro grande" o card continuava mostrando
  // o preço do carro pequeno (São Luís → Barreirinhas: R$ 650, e o grande é
  // R$ 900). Mostra o preço do veículo filtrado e diz qual é.
  // Promoção do site (carro pequeno, de dia): mostra o valor cheio riscado.
  const promocao = carro !== "grande" ? rota.precoPromocao : undefined;
  const preco =
    carro === "grande" ? (rota.precoGrande ?? rota.precoPequeno) : (promocao ?? rota.precoPequeno);
  return (
    <article className="group flex flex-col overflow-hidden rounded-lg border border-border bg-card">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted">
        <img
          src={rota.foto}
          alt={`Transfer ${rota.origem} para ${rota.destino}`}
          loading="lazy"
          decoding="async"
          width={800}
          height={600}
          className="absolute inset-0 size-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
          style={{ objectPosition: focoDaFoto(rota.foto) }}
        />
        {/* Achado revisando um print de referência trazido pelo usuário:
            selos empilhados sobre a foto (direção + destaque), em cores
            sólidas e bem contrastadas — mantendo o tema escuro, mas com
            mais peso visual que o antigo bg-background/85 (quase invisível
            contra fotos claras). Sem inventar rótulo de "compartilhado/
            privado": aqui todo transfer é particular, não faz sentido
            distinguir isso — os dois selos usados já são dado real
            (ida_e_volta e destaque). */}
        <div className="absolute left-3 top-3 flex flex-col items-start gap-1.5">
          <span className="rounded-sm bg-foreground px-2 py-1 text-xs font-bold uppercase tracking-widest text-background shadow-sm">
            {rota.ida_e_volta ? "Ida e volta" : "Somente ida"}
          </span>
          {rota.destaque && (
            <span className="rounded-sm bg-primary px-2 py-1 text-xs font-bold uppercase tracking-widest text-primary-foreground shadow-sm">
              {rota.destaque}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col p-5">
        <h3 className="font-display text-lg leading-tight text-balance break-words">
          {rota.origem} <span className="text-foreground/70">→</span> {rota.destino}
        </h3>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" /> {rota.duracao}
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin className="size-3.5" /> {rota.distancia}
          </span>
        </div>
        <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">{rota.resumo}</p>

        <div className="mt-5 flex items-end justify-between gap-3 border-t border-border pt-4">
          <div>
            <span className="block text-xs uppercase tracking-widest text-muted-foreground">
              A partir de
            </span>
            {promocao !== undefined && (
              <s className="mr-1.5 text-sm text-muted-foreground">{formatBRL(rota.precoPequeno)}</s>
            )}
            <span className="font-display text-2xl">{formatBRL(preco)}</span>
            <span className="ml-1 text-xs text-muted-foreground">
              / {carro === "grande" ? "carro grande" : "veículo"}
            </span>
          </div>
          <Button asChild size="sm" variant="secondary">
            <Link to="/transfers/$rota" params={{ rota: rota.slug }}>
              Ver detalhes <ArrowRight className="size-4" />
            </Link>
          </Button>
        </div>
      </div>
    </article>
  );
}
