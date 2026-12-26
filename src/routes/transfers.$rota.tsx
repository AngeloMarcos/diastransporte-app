import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Baby,
  CalendarCheck,
  CalendarOff,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Snowflake,
  Briefcase,
  UserRound,
} from "lucide-react";
import { Header } from "@/components/site/Header";
import { Footer } from "@/components/site/Footer";
import { RotaCard } from "@/components/site/RotaCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { toast } from "sonner";
import { EMPRESA, formatBRL, precoFinal, type Rota } from "@/data/rotas";
import { dadosEstruturadosServico, OG_IMAGEM } from "@/lib/seo";
import { listRotas } from "@/lib/rotas.functions";
import { mensagemReserva, whatsappLink } from "@/lib/whatsapp";
import { adicionarAoCarrinho } from "@/lib/carrinho";
import { RotaDetalheSkeleton } from "@/components/site/Skeletons";
import { ErroCarregamento } from "@/components/site/ErroCarregamento";
import { origemAtual } from "@/lib/origem-atual.functions";
import { hojeEmMaranhao } from "@/lib/fuso-maranhao";
import { periodoPelaHora } from "@/lib/periodo";
import logo from "@/assets/logo.jpeg";
import { focoDaFoto } from "@/lib/foco-foto";
import { cn } from "@/lib/utils";

const OUTRO_EMBARQUE = "outro";

export const Route = createFileRoute("/transfers/$rota")({
  loader: async ({ params }) => {
    const rotas = await listRotas();
    const rota = rotas.find((r) => r.slug === params.rota);
    if (!rota) throw notFound();
    return { rota, rotas, origem: await origemAtual() };
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return {
        meta: [
          { title: "Trecho não encontrado — Dias Transporte" },
          { name: "robots", content: "noindex" },
        ],
      };
    }
    const { rota, origem } = loaderData;
    const titulo = `Transfer ${rota.origem} → ${rota.destino} — Dias Transporte`;
    const desc = `${rota.resumo} A partir de ${formatBRL(rota.precoPromocao ?? rota.precoPequeno)} por veículo. Reserve pelo WhatsApp.`;
    return {
      meta: [
        { title: titulo },
        { name: "description", content: desc },
        { property: "og:title", content: titulo },
        { property: "og:description", content: desc },
        // Achado revisando SEO: nenhuma página tinha og:image/twitter:image
        // apesar de twitter:card=summary_large_image já estar declarado em
        // várias — todo link compartilhado no WhatsApp (o canal principal
        // do negócio) aparecia sem foto. Usa a logo como imagem provisória
        // (funciona, mas é quadrada — uma arte 1200x630 renderizaria
        // melhor no card horizontal). URL absoluta obrigatória: crawlers
        // de preview buscam a página de fora, não resolvem caminho
        // relativo ao navegador de quem compartilhou.
        ...(origem
          ? [
              { property: "og:image", content: `${origem}${OG_IMAGEM.caminho}` },
              { property: "og:image:width", content: String(OG_IMAGEM.largura) },
              { property: "og:image:height", content: String(OG_IMAGEM.altura) },
              { name: "twitter:image", content: `${origem}${OG_IMAGEM.caminho}` },
            ]
          : []),
        // Achado revisando SEO: nenhuma página do site tinha dado
        // estruturado — esta já tem um FAQ pronto (visível no Accordion
        // logo abaixo, mesma constante `faq`) que pode virar rich result
        // no Google. 'script:ld+json' é suportado nativamente pelo
        // TanStack Router (vira <script type="application/ld+json"> no
        // <head>, sem lib extra).
        ...(origem ? [{ "script:ld+json": dadosEstruturadosServico(origem, rota) }] : []),
        {
          "script:ld+json": {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: faq.map((f) => ({
              "@type": "Question",
              name: f.pergunta,
              acceptedAnswer: { "@type": "Answer", text: f.resposta },
            })),
          },
        },
      ],
    };
  },
  component: RotaDetalhe,
  pendingMs: 200,
  pendingMinMs: 300,
  pendingComponent: () => (
    <div className="min-h-screen">
      <Header />
      <RotaDetalheSkeleton />
      <Footer />
    </div>
  ),
  errorComponent: () => (
    <ErroCarregamento
      titulo="Não conseguimos carregar este trecho"
      descricao="A conexão pode ter oscilado. Tente de novo ou veja a lista completa de transfers."
      voltarPara="/transfers"
      voltarLabel="Ver todos os transfers"
    />
  ),
  notFoundComponent: () => (
    <ErroCarregamento
      titulo="Trecho não encontrado"
      descricao="Esse trecho saiu do ar ou o endereço está incorreto. Veja os trechos disponíveis."
      voltarPara="/transfers"
      voltarLabel="Ver todos os transfers"
    />
  ),
});

const diferenciais = [
  { icon: Snowflake, texto: "Veículos climatizados" },
  { icon: MapPin, texto: "Embarque no hotel ou aeroporto" },
  { icon: ShieldCheck, texto: "Motoristas especialistas no trajeto" },
];

const inclui = [
  "Motorista particular durante todo o trajeto",
  "Combustível e pedágios inclusos",
  "Ar-condicionado e água a bordo",
  "Acompanhamento do voo em embarques no aeroporto",
  "Paradas para banheiro e refeição no caminho",
];

// Uma fonte só pro Accordion visível e pro FAQPage (JSON-LD) no head() —
// achado revisando SEO: dado estruturado só vale a pena se bater com o que
// a pessoa realmente vê na página, então não duplica o texto em dois lugares.
const faq = [
  {
    pergunta: "O valor é por pessoa ou por carro?",
    resposta:
      "Por carro. O veículo é exclusivo do seu grupo, independente do número de passageiros (até o limite de cada porte).",
  },
  {
    pergunta: "Vocês buscam no aeroporto de madrugada?",
    resposta:
      "Sim. Acompanhamos o status do voo e o motorista aguarda no desembarque. Entre 18h e 5h aplica-se a tarifa noturna quando houver.",
  },
  {
    pergunta: "Como funciona o pagamento?",
    resposta:
      "Combinamos no WhatsApp: Pix, dinheiro ou cartão na maquininha do motorista. Sem taxa adicional escondida.",
  },
  {
    pergunta: "Posso cancelar?",
    resposta: `Cancelamento sem custo até ${String(EMPRESA.cancelamentoGratisHoras)}h antes do embarque. Alterações de horário podem ser feitas conforme disponibilidade.`,
  },
];

const politicas = [
  {
    icon: Briefcase,
    titulo: "Bagagem",
    texto:
      "Uma mala grande por passageiro no porta-malas, mais item de mão. Pranchas, bicicletas ou excesso de bagagem: avise ao reservar para confirmarmos o espaço no veículo.",
  },
  {
    icon: Baby,
    titulo: "Crianças",
    texto:
      "Crianças de colo (até 2 anos) não pagam. Cadeirinha ou bebê-conforto sob solicitação — informe a idade nas observações da reserva.",
  },
  {
    icon: CalendarOff,
    titulo: "Cancelamento",
    texto: `Grátis até ${String(EMPRESA.cancelamentoGratisHoras)}h antes do embarque. Depois disso, fale com a gente pelo WhatsApp para reagendar conforme disponibilidade.`,
  },
];

// undefined explícito nos campos: exactOptionalPropertyTypes exige, e é o que o
// "limpar erro ao digitar" faz.
type ErrosReserva = {
  data?: string | undefined;
  hora?: string | undefined;
  embarque?: string | undefined;
};

function RotaDetalhe() {
  const loaderData = Route.useLoaderData() as { rota: Rota; rotas: Rota[]; origem: string };
  const { rota, rotas } = loaderData;
  const navigate = useNavigate();
  const [indice, setIndice] = useState(0);
  const [data, setData] = useState("");
  const [hora, setHora] = useState("");
  // Sprint 2 (auditoria do site, A3): o período (tarifa dia / noite 18h às
  // 5h) NÃO é mais uma escolha manual — era um botão independente do
  // horário, então às 22:00 dava pra pagar a tarifa do dia. Agora sai do
  // horário digitado (src/lib/periodo.ts) e o banco deriva a mesma coisa
  // (migration 0014) em vez de confiar no que o navegador manda.
  const periodo = periodoPelaHora(hora) ?? "dia";
  const [erros, setErros] = useState<ErrosReserva>({});
  const horaRef = useRef<HTMLInputElement>(null);
  const botaoPrincipalRef = useRef<HTMLButtonElement>(null);
  const [principalVisivel, setPrincipalVisivel] = useState(false);
  useEffect(() => {
    const alvo = botaoPrincipalRef.current;
    if (!alvo || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(([e]) => setPrincipalVisivel(Boolean(e?.isIntersecting)));
    obs.observe(alvo);
    return () => obs.disconnect();
  }, []);
  const [carro, setCarro] = useState<"pequeno" | "grande">("pequeno");
  const [passageiros, setPassageiros] = useState(2);
  const [embarqueEscolha, setEmbarqueEscolha] = useState("");
  const [embarqueOutro, setEmbarqueOutro] = useState("");
  const [observacoes, setObservacoes] = useState("");
  // Achado revisando UX: no celular, o toast de campo faltando aparecia e
  // sumia sem indicar QUAL campo — a pessoa clicava "Adicionar" fixo no
  // rodapé sem saber que precisava rolar até a data ou o embarque.
  const dataRef = useRef<HTMLInputElement>(null);
  const embarqueRef = useRef<HTMLDivElement>(null);

  const maxPassageiros = carro === "pequeno" ? 4 : 5;
  const preco = precoFinal(rota, carro, periodo);
  const temNoite = rota.precoPequenoNoite !== undefined || rota.precoGrandeNoite !== undefined;
  // Só avisa "tarifa noturna" quando ela de fato muda o valor deste veículo.
  const tarifaNoturna =
    periodo === "noite" && precoFinal(rota, carro, "noite") !== precoFinal(rota, carro, "dia");
  // Achado revisando UX: "Grande" ficava selecionável mesmo em rotas sem
  // esse porte (precoGrande null) — só virava "Sob consulta" em silêncio,
  // sem indicar que a opção nem existe pra este trecho.
  const grandeDisponivel = rota.precoGrande !== null;
  // A zona ajuda a triagem, mas quem promete buscar na porta precisa do
  // endereço exato — combina os dois em vez de só um ou outro, pra não
  // obrigar o motorista a voltar a perguntar pelo WhatsApp depois.
  const embarqueLocal = [
    embarqueEscolha && embarqueEscolha !== OUTRO_EMBARQUE ? embarqueEscolha : null,
    embarqueOutro.trim() || null,
  ]
    .filter((v): v is string => Boolean(v))
    .join(" — ");
  // Data de hoje no relógio de Maranhão: em UTC, depois das 21h "hoje" já
  // virava amanhã e o próprio dia atual era recusado como data passada.
  const hojeISO = hojeEmMaranhao();

  const relacionadas = useMemo(
    () => rotas.filter((r: Rota) => r.slug !== rota.slug).slice(0, 3),
    [rotas, rota.slug],
  );

  const trecho = `${rota.origem} → ${rota.destino}`;

  /** Validação compartilhada por qualquer caminho de reserva (carrinho ou
   * WhatsApp direto) — achado revisando UX: "Reservar pelo WhatsApp" antes
   * não passava por aqui, então dava pra mandar mensagem sem data nem
   * embarque, direto contradizendo o aviso ao lado do campo de endereço. */
  function validarCampos(): boolean {
    // Erro inline no próprio campo (auditoria do site: o toast do topo
    // aparecia por cima do menu e sumia em segundos, sem dizer qual campo).
    // O primeiro campo inválido recebe foco.
    const novos: ErrosReserva = {};
    if (!data) novos.data = "Escolha a data do embarque.";
    else if (data < hojeISO) novos.data = "Escolha uma data a partir de hoje.";
    if (!hora) novos.hora = "Informe o horário — ele define a tarifa (dia ou noturna).";
    else if (periodoPelaHora(hora) === null) novos.hora = "Horário inválido.";
    if (!embarqueLocal) novos.embarque = "Escolha (ou informe) o local de embarque.";
    setErros(novos);
    if (novos.data) {
      dataRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      dataRef.current?.focus();
      return false;
    }
    if (novos.hora) {
      horaRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      horaRef.current?.focus();
      return false;
    }
    if (novos.embarque) {
      embarqueRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return false;
    }
    return true;
  }

  // Reserva online só existe pra rota que está no banco (tem id).
  const reservaOnline = Boolean(rota.id);

  /** Único caminho que cria a reserva: joga no carrinho. */
  function adicionarItem(): boolean {
    if (!validarCampos()) return false;
    if (!rota.id) {
      toast.error("Esta rota está indisponível para reserva no momento.");
      return false;
    }
    adicionarAoCarrinho({
      slug: rota.slug,
      rotaId: rota.id,
      trecho,
      origem: rota.origem,
      destino: rota.destino,
      data,
      hora,
      periodo,
      carro,
      passageiros,
      embarqueLocal,
      observacoes,
      valor: preco ?? null,
    });
    return true;
  }

  function adicionarEContinuar() {
    if (!adicionarItem()) return;
    toast.success("Adicionado ao carrinho.", {
      action: { label: "Ver carrinho", onClick: () => void navigate({ to: "/carrinho" }) },
    });
  }

  /** Atalho: mesma função de adicionar + vai direto ao checkout. */
  function reservarAgora() {
    if (!adicionarItem()) return;
    void navigate({ to: "/carrinho" });
  }

  const link = whatsappLink(
    mensagemReserva({
      rota: `${rota.origem} → ${rota.destino}`,
      data: data || undefined,
      hora: hora || undefined,
      periodo: periodo === "noite" ? "Noite (18h às 5h)" : "Dia",
      carro: carro === "pequeno" ? "Carro pequeno (até 4)" : "Carro grande (até 5)",
      passageiros,
      embarque: embarqueLocal || undefined,
      valor: preco ? formatBRL(preco) : "sob consulta",
    }),
  );

  /** Não passa mais direto pelo href do link — exige a mesma validação de
   * data/embarque que "Adicionar ao carrinho" já exige, senão a mensagem
   * chega faltando justo o que o motorista precisa pra não perguntar de
   * novo. */
  function reservarPeloWhatsapp() {
    if (!validarCampos()) return;
    window.open(link, "_blank", "noreferrer");
  }

  return (
    <div className="min-h-screen">
      <Header />

      <div className="mx-auto max-w-6xl px-4 pt-8">
        <nav className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Link to="/" className="hover:text-foreground">
            Início
          </Link>
          <span>›</span>
          <Link to="/transfers" className="hover:text-foreground">
            Transfers
          </Link>
          <span>›</span>
          <span className="text-foreground">
            {rota.origem} → {rota.destino}
          </span>
        </nav>
      </div>

      {/* Sprint 3: no celular a ordem é título → formulário → resto (antes o
          formulário vinha antes do próprio nome da rota). No computador o
          título e o conteúdo ficam na coluna da esquerda e o formulário na
          direita, ocupando as duas linhas, como antes. */}
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 lg:grid-cols-[1fr_360px] lg:gap-x-10 lg:gap-y-0">
        <div className="order-1 lg:order-none lg:col-start-1 lg:row-start-1">
          <h1 className="font-display text-fluid-2xl leading-tight">
            {rota.origem} <span className="text-foreground/70">→</span> {rota.destino}
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">{rota.resumo}</p>
        </div>

        <div className="order-3 lg:order-none lg:col-start-1 lg:row-start-2">
          <div className="flex flex-wrap gap-2 lg:mt-5">
            {diferenciais.map((d) => (
              <span
                key={d.texto}
                className="inline-flex items-center gap-2 rounded-sm border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground"
              >
                <d.icon className="size-3.5 text-primary" /> {d.texto}
              </span>
            ))}
          </div>

          <div className="relative mt-6 overflow-hidden rounded-lg border border-border">
            <img
              src={rota.galeria[indice]}
              alt={`Transfer ${rota.origem} para ${rota.destino} — foto ${indice + 1}`}
              width={960}
              height={600}
              decoding="async"
              fetchPriority={indice === 0 ? "high" : "auto"}
              className="aspect-[16/10] w-full object-cover object-center"
              style={{ objectPosition: focoDaFoto(rota.galeria[indice]) }}
            />

            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between p-3">
              <button
                type="button"
                aria-label="Foto anterior"
                onClick={() => setIndice((i) => (i === 0 ? rota.galeria.length - 1 : i - 1))}
                className="rounded-sm bg-background/80 p-2 backdrop-blur"
              >
                <ChevronLeft className="size-4" />
              </button>
              <span className="rounded-sm bg-background/80 px-2 py-1 text-xs backdrop-blur">
                {indice + 1}/{rota.galeria.length}
              </span>
              <button
                type="button"
                aria-label="Próxima foto"
                onClick={() => setIndice((i) => (i + 1) % rota.galeria.length)}
                className="rounded-sm bg-background/80 p-2 backdrop-blur"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-xs uppercase tracking-widest text-muted-foreground">Duração</p>
              <p className="mt-1 inline-flex items-center gap-2 text-sm">
                <Clock className="size-4 text-primary" /> {rota.duracao}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-xs uppercase tracking-widest text-muted-foreground">Distância</p>
              <p className="mt-1 inline-flex items-center gap-2 text-sm">
                <MapPin className="size-4 text-primary" /> {rota.distancia}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-xs uppercase tracking-widest text-muted-foreground">Saídas</p>
              <p className="mt-1 text-sm">Horário livre, definido por você</p>
            </div>
          </div>

          <h2 className="mt-12 font-display text-fluid-lg">Sobre o trecho</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{rota.descricao}</p>

          <h2 className="mt-10 font-display text-fluid-lg">Tarifário 2026</h2>
          <div className="mt-4 overflow-hidden rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-card text-left text-xs uppercase tracking-widest text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Período</th>
                  <th className="px-4 py-3">Carro pequeno</th>
                  <th className="px-4 py-3">Carro grande</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-border">
                  <td className="px-4 py-3">Dia</td>
                  <td className="px-4 py-3">
                    {rota.precoPromocao !== undefined ? (
                      <>
                        <s className="mr-1.5 text-muted-foreground">
                          {formatBRL(rota.precoPequeno)}
                        </s>
                        <strong className="text-primary-text">
                          {formatBRL(rota.precoPromocao)}
                        </strong>{" "}
                        <span className="text-xs text-muted-foreground">promoção no site</span>
                      </>
                    ) : (
                      formatBRL(rota.precoPequeno)
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {rota.precoGrande ? formatBRL(rota.precoGrande) : "Sob consulta"}
                  </td>
                </tr>
                {temNoite && (
                  <tr className="border-t border-border">
                    <td className="px-4 py-3">Noite (18h às 5h)</td>
                    <td className="px-4 py-3">
                      {formatBRL(rota.precoPequenoNoite ?? rota.precoPequeno)}
                    </td>
                    <td className="px-4 py-3">
                      {(rota.precoGrandeNoite ?? rota.precoGrande)
                        ? formatBRL((rota.precoGrandeNoite ?? rota.precoGrande) as number)
                        : "Sob consulta"}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Valores por veículo, não por pessoa.{" "}
            {rota.ida_e_volta ? "Trecho disponível nos dois sentidos." : "Trecho de ida."}
          </p>

          <h2 className="mt-10 font-display text-fluid-lg">Inclui</h2>
          <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
            {inclui.map((i) => (
              <li key={i} className="flex gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-primary" /> {i}
              </li>
            ))}
          </ul>

          <h2 className="mt-10 font-display text-fluid-lg">Locais de embarque</h2>
          <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
            {rota.embarque.map((e: string) => (
              <li key={e} className="flex gap-2">
                <MapPin className="mt-0.5 size-4 shrink-0 text-primary" /> {e}
              </li>
            ))}
          </ul>

          <h2 className="mt-10 font-display text-fluid-lg">Políticas de viagem</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {politicas.map((p) => (
              <div key={p.titulo} className="rounded-lg border border-border bg-card p-4">
                <p.icon className="size-5 text-primary" />
                <p className="mt-2 text-sm font-medium">{p.titulo}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{p.texto}</p>
              </div>
            ))}
          </div>

          <h2 className="mt-10 font-display text-fluid-lg">Perguntas frequentes</h2>
          <Accordion type="single" collapsible className="mt-4">
            {faq.map((f, i) => (
              <AccordionItem key={f.pergunta} value={String(i + 1)}>
                <AccordionTrigger>{f.pergunta}</AccordionTrigger>
                <AccordionContent>{f.resposta}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>

        {/* order-first no celular: achado revisando UX — o formulário de
            reserva vinha DEPOIS de galeria/tarifas/FAQ na ordem do DOM, e
            sem grid-template em telas pequenas isso significava rolar a
            página inteira antes de conseguir reservar. lg:order-none
            restaura a ordem natural (conteúdo à esquerda, formulário à
            direita) a partir do breakpoint onde o grid de 2 colunas entra. */}
        <aside className="order-2 lg:order-none lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:sticky lg:top-24 lg:h-fit">
          <div className="rounded-lg border border-border bg-card p-6">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">Valor total</p>
            <p className="mt-1 font-display text-4xl">
              {preco ? formatBRL(preco) : "Sob consulta"}
            </p>
            <p className="text-xs text-muted-foreground">
              por veículo, até {maxPassageiros} passageiros
            </p>

            <div className="mt-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="data">Data do embarque</Label>
                  {/* Sem "required": este input não está dentro de um <form>
                      de verdade (o botão "Adicionar" é onClick, não
                      submit), então o atributo nunca disparava a validação
                      nativa do navegador — achado revisando UX, era código
                      morto que sugeria uma garantia que não existia. A
                      validação real é validarCampos() acima. */}
                  <Input
                    id="data"
                    ref={dataRef}
                    type="date"
                    min={hojeISO}
                    value={data}
                    onChange={(e) => {
                      setData(e.target.value);
                      setErros((x) => ({ ...x, data: undefined }));
                    }}
                    aria-invalid={Boolean(erros.data)}
                    aria-describedby={erros.data ? "erro-data" : undefined}
                    className="mt-2"
                  />
                  {erros.data && (
                    <p id="erro-data" role="alert" className="mt-1 text-xs text-red-400">
                      {erros.data}
                    </p>
                  )}
                </div>
                <div>
                  <Label htmlFor="hora">Horário</Label>
                  <Input
                    id="hora"
                    ref={horaRef}
                    type="time"
                    value={hora}
                    onChange={(e) => {
                      setHora(e.target.value);
                      setErros((x) => ({ ...x, hora: undefined }));
                    }}
                    aria-invalid={Boolean(erros.hora)}
                    aria-describedby={erros.hora ? "erro-hora" : undefined}
                    className="mt-2"
                  />
                  {erros.hora && (
                    <p id="erro-hora" role="alert" className="mt-1 text-xs text-red-400">
                      {erros.hora}
                    </p>
                  )}
                </div>
              </div>

              {/* O período não é mais um botão: sai do horário digitado (ver
                  o comentário em periodo, acima). Só mostra o aviso onde a
                  tarifa noturna existe de verdade. */}
              {temNoite && (
                <p
                  className={
                    tarifaNoturna
                      ? "rounded-md border border-primary/40 bg-primary/10 p-3 text-xs text-foreground"
                      : "text-xs text-muted-foreground"
                  }
                  aria-live="polite"
                >
                  {tarifaNoturna
                    ? "Tarifa noturna aplicada (viagens das 18h às 5h)."
                    : "Viagens das 18h às 5h têm tarifa noturna — o valor se ajusta ao horário escolhido."}
                </p>
              )}

              <div>
                <Label>Veículo</Label>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant={carro === "pequeno" ? "default" : "secondary"}
                    onClick={() => {
                      setCarro("pequeno");
                      setPassageiros((p) => Math.min(p, 4));
                    }}
                  >
                    Pequeno
                  </Button>
                  <Button
                    type="button"
                    variant={carro === "grande" ? "default" : "secondary"}
                    disabled={!grandeDisponivel}
                    title={
                      grandeDisponivel ? undefined : "Não oferecemos carro grande neste trecho"
                    }
                    onClick={() => setCarro("grande")}
                  >
                    Grande
                  </Button>
                </div>
                {!grandeDisponivel && (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Carro grande não disponível para este trecho.
                  </p>
                )}
              </div>

              <div>
                <Label>Passageiros</Label>
                <div className="mt-2 flex items-center justify-between rounded-sm border border-border px-3 py-2">
                  <span className="inline-flex items-center gap-2 text-sm">
                    <UserRound className="size-4 text-primary" /> {passageiros}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="icon"
                      variant="secondary"
                      aria-label="Remover passageiro"
                      onClick={() => setPassageiros((p) => Math.max(1, p - 1))}
                    >
                      <Minus className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="secondary"
                      aria-label="Adicionar passageiro"
                      onClick={() => {
                        if (passageiros < maxPassageiros) {
                          setPassageiros((p) => p + 1);
                        } else if (carro === "pequeno" && grandeDisponivel) {
                          // Em vez de travar em silêncio no limite do carro pequeno,
                          // troca pro grande (que comporta mais) e avisa.
                          setCarro("grande");
                          setPassageiros(5);
                          toast.message("Para 5 passageiros usamos o carro grande.", {
                            description: "O valor foi atualizado para o carro grande.",
                          });
                        } else {
                          toast.message(
                            `O limite deste veículo é de ${String(maxPassageiros)} passageiros.`,
                            {
                              description: "Para um grupo maior, peça um orçamento pelo WhatsApp.",
                            },
                          );
                        }
                      }}
                    >
                      <Plus className="size-4" />
                    </Button>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6" ref={embarqueRef}>
              <Label htmlFor="embarque">Zona de embarque</Label>
              <Select
                value={embarqueEscolha}
                onValueChange={(v) => {
                  setEmbarqueEscolha(v);
                  setErros((x) => ({ ...x, embarque: undefined }));
                }}
              >
                <SelectTrigger id="embarque" className="mt-2">
                  <SelectValue placeholder="De onde você sai?" />
                </SelectTrigger>
                <SelectContent>
                  {rota.embarque.map((local) => (
                    <SelectItem key={local} value={local}>
                      {local}
                    </SelectItem>
                  ))}
                  <SelectItem value={OUTRO_EMBARQUE}>Não está na lista</SelectItem>
                </SelectContent>
              </Select>
              {erros.embarque && (
                <p role="alert" className="mt-1 text-xs text-red-400">
                  {erros.embarque}
                </p>
              )}
              <Label htmlFor="endereco" className="mt-4 block">
                Endereço completo ou ponto de referência
              </Label>
              <Input
                id="endereco"
                value={embarqueOutro}
                onChange={(e) => {
                  setEmbarqueOutro(e.target.value);
                  setErros((x) => ({ ...x, embarque: undefined }));
                }}
                placeholder="Ex: Hotel Pousada Mar Azul, Rua das Flores nº 123"
                maxLength={200}
                className="mt-2"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Ajuda o motorista a te encontrar sem precisar perguntar de novo pelo WhatsApp.
              </p>
            </div>

            <div className="mt-4">
              <Label htmlFor="obs">Observações (opcional)</Label>
              <Input
                id="obs"
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Ex: voo G3 1234, cadeirinha de criança"
                maxLength={300}
                className="mt-2"
              />
            </div>

            {/* Auditoria do site: sem rota.id (rota de fallback estático, banco
                fora do ar) "Adicionar ao carrinho" só mostrava um erro. Nesse
                caso a reserva online nem é oferecida — fica o WhatsApp, que
                funciona sem depender do banco. */}
            {/* Um botão principal (auditoria, P1 item 6): antes eram três do
                mesmo peso competindo. "Reservar agora" leva ao carrinho, que
                finaliza sem conta (só nome e WhatsApp); carrinho e WhatsApp
                ficam como opções secundárias. */}
            {reservaOnline ? (
              <>
                <Button
                  ref={botaoPrincipalRef}
                  size="lg"
                  className="mt-4 h-12 w-full text-base"
                  onClick={reservarAgora}
                >
                  <CalendarCheck className="size-5" /> Reservar agora
                </Button>
                {/* Sprint 3: um principal; WhatsApp em contorno; carrinho como
                    link de texto para quem quer juntar mais de um trecho. */}
                <Button
                  variant="outline"
                  className="mt-2 w-full border-whats/60 text-whats hover:bg-whats/10 hover:text-whats"
                  onClick={reservarPeloWhatsapp}
                >
                  <MessageCircle className="size-4" /> Reservar pelo WhatsApp
                </Button>
                <button
                  type="button"
                  onClick={adicionarEContinuar}
                  className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-1.5 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground hover:no-underline"
                >
                  <ShoppingBag className="size-4" /> Adicionar e escolher outro trecho
                </button>
              </>
            ) : (
              <>
                <p className="mt-4 rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                  A reserva online deste trecho está temporariamente indisponível. Você pode
                  reservar agora pelo WhatsApp com os dados acima.
                </p>
                <Button
                  size="lg"
                  className="mt-2 h-12 w-full bg-whats text-base text-whats-foreground hover:bg-whats/90"
                  onClick={reservarPeloWhatsapp}
                >
                  <MessageCircle className="size-5" /> Reservar pelo WhatsApp
                </Button>
              </>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              {reservaOnline
                ? "Sem cadastro: no próximo passo você só informa nome e WhatsApp. "
                : ""}
              Cancelamento grátis até {EMPRESA.cancelamentoGratisHoras}h antes.
            </p>
          </div>
        </aside>
      </div>

      <section className="mx-auto max-w-6xl px-4 py-section">
        <h2 className="font-display text-fluid-lg">Continue explorando</h2>
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {relacionadas.map((r) => (
            <RotaCard key={r.slug} rota={r} />
          ))}
        </div>
      </section>

      {/* Barra fixa no rodapé (mobile): preço + reservar. Some enquanto o
          botão principal do formulário está na tela (não repete o mesmo
          botão duas vezes). */}
      <div aria-hidden className="h-24 md:hidden" />
      <div
        className={cn(
          "fixed inset-x-0 bottom-[calc(4.25rem+var(--safe-bottom))] z-40 border-t border-border bg-background/95 px-4 py-3 backdrop-blur transition-transform md:hidden",
          principalVisivel && "pointer-events-none translate-y-[200%]",
        )}
        aria-hidden={principalVisivel || undefined}
      >
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">
              Total por veículo
            </p>
            <p className="truncate font-display text-fluid-lg">
              {preco ? formatBRL(preco) : "Sob consulta"}
            </p>
          </div>
          {reservaOnline ? (
            <Button className="min-h-11 shrink-0" onClick={reservarAgora}>
              <CalendarCheck className="size-4" /> Reservar
            </Button>
          ) : (
            <Button
              className="min-h-11 shrink-0 bg-whats text-whats-foreground hover:bg-whats/90"
              onClick={reservarPeloWhatsapp}
            >
              <MessageCircle className="size-4" /> WhatsApp
            </Button>
          )}
        </div>
      </div>

      <Footer />
    </div>
  );
}
