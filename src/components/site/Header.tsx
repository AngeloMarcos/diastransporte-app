import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Car,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  MessageCircle,
  ShoppingBag,
  UserRound,
} from "lucide-react";

import logo from "@/assets/logo-96.webp";
import { EMPRESA } from "@/data/rotas";
import { whatsappLink } from "@/lib/whatsapp";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { encerrarSessaoAtual, useAuth } from "@/hooks/useAuth";
import { useCarrinho } from "@/lib/carrinho";

const links = [
  { to: "/transfers", label: "Transfers" },
  { to: "/frota", label: "Frota" },
  { to: "/contato", label: "Contato" },
] as const;

export function Header() {
  const { user, isAdmin, isMotorista, carregando } = useAuth();
  const { itens: itensCarrinho } = useCarrinho();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  async function sair() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await encerrarSessaoAtual();
    void navigate({ to: "/", replace: true });
  }

  return (
    <header className="sticky top-0 z-50 border-b border-border bg-background/85 pt-[var(--safe-top)] backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
        <Link to="/" className="flex min-w-0 min-h-11 items-center gap-2.5">
          <img
            src={logo}
            alt="Logo Dias Transporte"
            width={44}
            height={44}
            decoding="async"
            className="h-11 w-11 shrink-0 rounded-sm object-contain"
          />

          <span className="min-w-0 leading-tight">
            <span className="block truncate font-display text-base tracking-wide">
              {EMPRESA.nome}
            </span>
            <span className="block truncate text-xs uppercase tracking-[0.12em] text-muted-foreground">
              {EMPRESA.base}
            </span>
          </span>
        </Link>

        <nav className="hidden items-center gap-6 md:flex">
          {links.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="text-sm font-medium uppercase tracking-wide text-muted-foreground transition-colors hover:text-foreground"
              activeProps={{ className: "text-foreground" }}
            >
              {l.label}
            </Link>
          ))}

          {/* Carrinho com contador (auditoria, P1 item 6): no celular ele
              já fica na barra inferior; no computador não aparecia. */}
          {!isAdmin && (
            <Link
              to="/carrinho"
              aria-label={
                itensCarrinho.length > 0
                  ? `Carrinho, ${itensCarrinho.length} ${itensCarrinho.length === 1 ? "item" : "itens"}`
                  : "Carrinho vazio"
              }
              className="relative inline-flex size-10 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              activeProps={{ className: "text-foreground" }}
            >
              <ShoppingBag className="size-5" />
              {itensCarrinho.length > 0 && (
                <span
                  aria-hidden
                  className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-primary px-1 text-[11px] font-semibold leading-5 text-primary-foreground"
                >
                  {itensCarrinho.length}
                </span>
              )}
            </Link>
          )}

          {carregando ? (
            // Evita a "piscada de deslogado": até a sessão resolver, não
            // afirma nem Entrar nem o menu de conta — só um placeholder neutro.
            <Skeleton className="h-9 w-24 rounded-md" />
          ) : user ? (
            isAdmin ? (
              // Equipe: o painel é a casa do admin. Aqui, no site público, só um
              // botão pra voltar a ele (nada de "Minhas viagens" de cliente).
              <>
                <Button asChild size="sm">
                  <Link to="/admin">
                    <LayoutDashboard className="size-4" /> Voltar ao painel
                  </Link>
                </Button>
                <Button size="sm" variant="secondary" onClick={() => void sair()}>
                  <LogOut className="size-4" /> Sair
                </Button>
              </>
            ) : (
              <>
                <Link
                  to="/minhas-viagens"
                  className="inline-flex items-center gap-1.5 text-sm font-medium uppercase tracking-wide text-muted-foreground transition-colors hover:text-foreground"
                  activeProps={{ className: "text-foreground" }}
                >
                  <UserRound className="size-4" /> Minhas viagens
                </Link>
                {isMotorista && (
                  <Link
                    to="/motorista"
                    className="inline-flex items-center gap-1.5 text-sm font-medium uppercase tracking-wide text-muted-foreground transition-colors hover:text-foreground"
                    activeProps={{ className: "text-foreground" }}
                  >
                    <Car className="size-4" /> Minhas corridas
                  </Link>
                )}
                <Button size="sm" variant="secondary" onClick={() => void sair()}>
                  <LogOut className="size-4" /> Sair
                </Button>
              </>
            )
          ) : (
            <Button asChild size="sm" variant="secondary">
              <Link to="/auth">
                <LogIn className="size-4" /> Entrar
              </Link>
            </Button>
          )}

          {!isAdmin && (
            <Button asChild size="sm" className="bg-whats text-whats-foreground hover:bg-whats/90">
              <a
                href={whatsappLink("Olá! Quero informações sobre transfer.")}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle className="size-4" /> WhatsApp
              </a>
            </Button>
          )}
        </nav>

        {/* Mobile: uma ação secundária (navegação fica na barra inferior) —
            duas quando a pessoa acumula admin + motorista, achado
            revisando UX: antes disso, quem era as duas coisas nunca tinha
            um atalho de 1 toque pra "Minhas corridas" no celular, já que
            "isAdmin" sempre ganhava sozinho aqui. */}
        <div className="flex shrink-0 items-center gap-2 md:hidden">
          <MenuCelular logado={!!user && !isAdmin} />
          {isAdmin ? (
            <div className="flex shrink-0 items-center gap-2 md:hidden">
              <Link
                to="/admin"
                aria-label="Voltar ao painel"
                className="inline-grid size-11 shrink-0 place-items-center rounded-sm border border-border text-primary"
              >
                <LayoutDashboard className="size-5" />
              </Link>
            </div>
          ) : isMotorista ? (
            <Link
              to="/motorista"
              aria-label="Minhas corridas"
              className="inline-grid size-11 shrink-0 place-items-center rounded-sm border border-border text-primary md:hidden"
            >
              <Car className="size-5" />
            </Link>
          ) : (
            <a
              href={whatsappLink("Olá! Quero informações sobre transfer.")}
              target="_blank"
              rel="noreferrer"
              aria-label="Falar no WhatsApp"
              className="inline-grid size-11 shrink-0 place-items-center rounded-sm bg-whats text-whats-foreground md:hidden"
            >
              <MessageCircle className="size-5" />
            </a>
          )}
        </div>
      </div>
    </header>
  );
}

const linksMenuCelular = [
  { to: "/transfers", label: "Transfers" },
  { to: "/frota", label: "Frota" },
  { to: "/contato", label: "Contato" },
  { to: "/sobre", label: "Sobre nós" },
] as const;

/** Menu do celular (sprint 4): Frota, Contato e Sobre nós só existiam no
 * rodapé. A barra inferior continua com Início, Transfers, Carrinho e conta. */
function MenuCelular({ logado }: { logado: boolean }) {
  return (
    <Sheet>
      <SheetTrigger
        aria-label="Abrir menu"
        className="inline-grid size-11 shrink-0 place-items-center rounded-sm border border-border text-foreground"
      >
        <Menu className="size-5" />
      </SheetTrigger>
      <SheetContent side="right" className="w-72">
        <SheetTitle className="font-display text-lg">Menu</SheetTitle>
        <SheetDescription className="sr-only">Páginas do site</SheetDescription>
        <nav aria-label="Menu" className="mt-6 flex flex-col">
          {linksMenuCelular.map((l) => (
            <SheetClose asChild key={l.to}>
              <Link
                to={l.to}
                className="flex min-h-12 items-center border-b border-border text-base font-medium uppercase tracking-wide text-muted-foreground hover:text-foreground"
                activeProps={{ className: "text-foreground" }}
              >
                {l.label}
              </Link>
            </SheetClose>
          ))}
          {logado && (
            <SheetClose asChild>
              <Link
                to="/minhas-viagens"
                className="flex min-h-12 items-center border-b border-border text-base font-medium uppercase tracking-wide text-muted-foreground hover:text-foreground"
                activeProps={{ className: "text-foreground" }}
              >
                Minhas viagens
              </Link>
            </SheetClose>
          )}
        </nav>
      </SheetContent>
    </Sheet>
  );
}
