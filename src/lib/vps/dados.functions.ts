// Camada de dados da vitrine e do painel: server functions que autorizam pela
// sessão em cookie (auth.server.ts) antes de tocar no Postgres — não há RLS,
// a checagem é feita aqui. Chamadas pelas telas através de src/lib/dados.ts.
import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";

import type {
  AgendamentoRow,
  AuditoriaRow,
  ConteudoBloco,
  FotoGaleriaRow,
  NovaReserva,
  UsuarioAdmin,
  VeiculoFrotaRow,
} from "@/lib/dados-tipos";
import type { RotaRow } from "@/lib/rotasMap";
import {
  diferencaCampos,
  registrarAuditoria,
  semMudancas,
  type AtorAuditoria,
  type EventoAuditoria,
} from "@/lib/auditoria";
import { hojeEmMaranhao } from "@/lib/fuso-maranhao";
import { HORA_REGEX } from "@/lib/periodo";
import {
  faltandoParaPublicarRota,
  faltandoParaPublicarVeiculo,
  textoMalas,
  textoPassageiros,
} from "@/lib/publicacao";
import { senhaForte, SENHA_REGRA_TEXTO } from "@/lib/senha";
import { transicaoValidaAgendamento, type StatusAgendamento } from "@/lib/status";

async function contexto() {
  const [
    { lerCookieSessao, exigirUsuario, exigirAdmin, exigirMotorista, usuarioDaSessao },
    { sql },
  ] = await Promise.all([import("./auth.server"), import("./db.server")]);
  const token = lerCookieSessao(getRequestHeader("cookie") ?? null);
  return {
    sql: sql(),
    usuario: () => exigirUsuario(token),
    /** Usuário logado, ou null para visitante (rotas públicas). */
    usuarioOpcional: () => usuarioDaSessao(token),
    admin: () => exigirAdmin(token),
    motorista: () => exigirMotorista(token),
    // Trilha de auditoria (migration 0012) — chamar DEPOIS da escrita, com o
    // admin devolvido por ctx.admin(). Best-effort, ver auditoria.server.ts.
    auditar: async (ator: AtorAuditoria, ev: EventoAuditoria) => {
      const { gravarAuditoria } = await import("./auditoria.server");
      await gravarAuditoria(ator, ev);
    },
  };
}

const COLUNAS_ROTA = `id, slug, origem, destino, ida_e_volta, duracao, distancia,
  preco_pequeno, preco_grande, preco_pequeno_noite, preco_grande_noite, preco_promocao, destaque,
  popularidade, resumo, descricao, embarque, foto, galeria, ativo, updated_at`;

// ------------------------------------------------------------------ rotas
export const vpsListRotasAdmin = createServerFn({ method: "GET" }).handler(
  async (): Promise<RotaRow[]> => {
    const ctx = await contexto();
    await ctx.admin();
    return ctx.sql<RotaRow[]>`
      SELECT ${ctx.sql.unsafe(COLUNAS_ROTA)} FROM public.rotas ORDER BY popularidade DESC
    `.then((linhas) => [...linhas]);
  },
);

// Sem sessão nenhuma — equivalente à policy "Rotas ativas públicas" do
// Supabase (USING (ativo OR admin)), aqui só a metade pública mesmo, já que
// quem quer ver as inativas usa vpsListRotasAdmin. Chamada por
// rotas.functions.ts::listRotas — sem isto, a home e o
// /transfers nunca liam o Postgres da VPS de jeito nenhum (só caíam no
// fallback estático), então editar uma rota no admin não tinha efeito
// nenhum no site público. Bug real, achado revisando o front-end.
export const vpsListRotasPublicas = createServerFn({ method: "GET" }).handler(
  async (): Promise<RotaRow[]> => {
    const { sql } = await import("./db.server");
    const db = sql();
    return db<RotaRow[]>`
      SELECT ${db.unsafe(COLUNAS_ROTA)} FROM public.rotas WHERE ativo ORDER BY popularidade DESC
    `.then((linhas) => [...linhas]);
  },
);

const novaRota = z.object({
  slug: z.string().min(1).max(120),
  origem: z.string().min(1).max(120),
  destino: z.string().min(1).max(120),
  duracao: z.string().max(60).default(""),
  distancia: z.string().max(60).default(""),
  preco_pequeno: z.number().int().min(0).default(0),
  resumo: z.string().max(2000).default(""),
});

export const vpsCriarRota = createServerFn({ method: "POST" })
  .inputValidator((data) => novaRota.parse(data))
  .handler(async ({ data }) => {
    const ctx = await contexto();
    const admin = await ctx.admin();
    const [criada] = await ctx.sql<{ id: string }[]>`
      INSERT INTO public.rotas (slug, origem, destino, duracao, distancia, preco_pequeno, resumo, ativo)
      VALUES (${data.slug}, ${data.origem}, ${data.destino}, ${data.duracao}, ${data.distancia},
              ${data.preco_pequeno}, ${data.resumo}, false)
      RETURNING id
    `;
    await ctx.auditar(admin, {
      acao: "criar",
      entidade: "rota",
      entidadeId: criada?.id,
      resumo: `Rota criada: ${data.origem} → ${data.destino}`,
      depois: { slug: data.slug, preco_pequeno: data.preco_pequeno },
    });
    return { ok: true };
  });

// Campos da rota que entram na comparação da trilha de auditoria (todos os
// editáveis pelo admin — inclui os quatro preços, o que mais importa auditar).
const CAMPOS_ROTA_AUDITADOS = [
  "ida_e_volta",
  "embarque",
  "popularidade",
  "origem",
  "destino",
  "duracao",
  "distancia",
  "preco_pequeno",
  "preco_grande",
  "preco_pequeno_noite",
  "preco_grande_noite",
  "preco_promocao",
  "destaque",
  "resumo",
  "descricao",
  "foto",
  "galeria",
  "ativo",
] as const;

const rotaEditada = z
  .object({
    id: z.string().uuid(),
    // Sprint 3 (auditoria, A6): o admin não conseguia editar estes três.
    ida_e_volta: z.boolean(),
    embarque: z.array(z.string().trim().min(1).max(200)).max(30),
    popularidade: z.number().int().min(0).max(9999),
    origem: z.string().min(1).max(120),
    destino: z.string().min(1).max(120),
    duracao: z.string().max(60),
    distancia: z.string().max(60),
    preco_pequeno: z.number().int().min(0),
    preco_grande: z.number().int().min(0).nullable(),
    preco_pequeno_noite: z.number().int().min(0).nullable(),
    preco_grande_noite: z.number().int().min(0).nullable(),
    /** Só reserva do site, carro pequeno de dia; NULL = sem promoção. */
    preco_promocao: z.number().int().min(1).nullable(),
    destaque: z.string().max(120).nullable(),
    resumo: z.string().max(2000),
    descricao: z.string().max(8000),
    foto: z.string().max(2000),
    galeria: z.array(z.string().max(2000)).max(30),
    ativo: z.boolean(),
  })
  .superRefine((d, ctx) => {
    // Rota VISÍVEL precisa de foto, resumo e preço — senão vai pro ar como
    // card com imagem vazia. Rascunho (ativo = false) pode estar pela metade.
    if (!d.ativo) return;
    const falta = faltandoParaPublicarRota(d);
    if (falta.length) {
      ctx.addIssue({
        code: "custom",
        message: `Para deixar a rota visível falta: ${falta.join(", ")}.`,
      });
    }
  });

export const vpsSalvarRota = createServerFn({ method: "POST" })
  .inputValidator((data) => rotaEditada.parse(data))
  .handler(async ({ data }) => {
    const ctx = await contexto();
    const admin = await ctx.admin();
    // Achado revisando o pipeline de imagens: cada troca de foto gravava um
    // arquivo novo em /api/uploads/ e nunca apagava o antigo — o disco só
    // crescia. Lê o antes, grava o depois, apaga (best-effort, fora do
    // caminho crítico) o que saiu de uso. Ver uploads.server.ts::removerUploadSeForUm.
    // (o antes também alimenta a trilha de auditoria: preço mudou de quanto pra quanto)
    const [antes] = await ctx.sql<Record<string, unknown>[]>`
      SELECT ${ctx.sql.unsafe(CAMPOS_ROTA_AUDITADOS.join(", "))} FROM public.rotas WHERE id = ${data.id}
    `;
    await ctx.sql`
      UPDATE public.rotas SET
        ida_e_volta = ${data.ida_e_volta},
        embarque = ${data.embarque},
        popularidade = ${data.popularidade},
        origem = ${data.origem},
        destino = ${data.destino},
        duracao = ${data.duracao},
        distancia = ${data.distancia},
        preco_pequeno = ${data.preco_pequeno},
        preco_grande = ${data.preco_grande},
        preco_pequeno_noite = ${data.preco_pequeno_noite},
        preco_grande_noite = ${data.preco_grande_noite},
        preco_promocao = ${data.preco_promocao},
        destaque = ${data.destaque},
        resumo = ${data.resumo},
        descricao = ${data.descricao},
        foto = ${data.foto},
        galeria = ${data.galeria},
        ativo = ${data.ativo}
      WHERE id = ${data.id}
    `;
    if (antes) {
      const novos = new Set([data.foto, ...data.galeria]);
      const fotoAntes = antes["foto"] as string;
      const galeriaAntes = antes["galeria"] as string[];
      const removidos = [fotoAntes, ...galeriaAntes].filter((u) => !novos.has(u));
      void import("./uploads.server").then(({ removerUploadSeForUm }) => {
        for (const u of removidos) void removerUploadSeForUm(u);
      });
      const diff = diferencaCampos(antes, data, CAMPOS_ROTA_AUDITADOS);
      if (!semMudancas(diff)) {
        await ctx.auditar(admin, {
          acao: "editar",
          entidade: "rota",
          entidadeId: data.id,
          resumo: `Rota ${data.origem} → ${data.destino}: alterou ${Object.keys(diff.antes).join(", ")}`,
          ...diff,
        });
      }
    }
    return { ok: true };
  });

export const vpsRemoverRota = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    const ctx = await contexto();
    const admin = await ctx.admin();
    const [removida] = await ctx.sql<
      { foto: string; galeria: string[]; origem: string; destino: string; preco_pequeno: number }[]
    >`
      DELETE FROM public.rotas WHERE id = ${data.id}
      RETURNING foto, galeria, origem, destino, preco_pequeno
    `;
    if (removida) {
      await ctx.auditar(admin, {
        acao: "remover",
        entidade: "rota",
        entidadeId: data.id,
        resumo: `Rota removida: ${removida.origem} → ${removida.destino}`,
        antes: { preco_pequeno: removida.preco_pequeno },
      });
      void import("./uploads.server").then(({ removerUploadSeForUm }) => {
        for (const u of [removida.foto, ...removida.galeria]) void removerUploadSeForUm(u);
      });
    }
    return { ok: true };
  });

// ----------------------------------------------------------- agendamentos
export const vpsListAgendamentos = createServerFn({ method: "GET" }).handler(
  async (): Promise<AgendamentoRow[]> => {
    const ctx = await contexto();
    await ctx.admin();
    return ctx.sql<AgendamentoRow[]>`
      SELECT * FROM public.agendamentos ORDER BY created_at DESC
    `.then((linhas) => [...linhas]);
  },
);

export const vpsMinhasViagens = createServerFn({ method: "GET" }).handler(
  async (): Promise<AgendamentoRow[]> => {
    const ctx = await contexto();
    const usuario = await ctx.usuario();
    return ctx.sql<AgendamentoRow[]>`
      SELECT * FROM public.agendamentos WHERE user_id = ${usuario.id} ORDER BY created_at DESC
    `.then((linhas) => [...linhas]);
  },
);

// Autoatendimento: o próprio cliente cancela uma viagem dele (não exige
// admin, diferente de vpsAtualizarStatus). Só sai de pendente/confirmado —
// nunca reabre uma cancelada nem mexe em concluída — e só a própria linha,
// filtrando por user_id direto na query em vez de confiar só na sessão.
export const vpsCancelarMinhaViagem = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    const ctx = await contexto();
    const usuario = await ctx.usuario();
    const linhas = await ctx.sql<{ id: string }[]>`
      UPDATE public.agendamentos
         SET status = 'cancelado'
       WHERE id = ${data.id}
         AND user_id = ${usuario.id}
         AND status IN ('pendente', 'confirmado')
       RETURNING id
    `;
    if (!linhas[0]) {
      throw new Error("Não foi possível cancelar (reserva não encontrada ou já concluída).");
    }
    return { ok: true };
  });

const reserva = z.object({
  rota_id: z.string().uuid(),
  trecho: z.string().min(1).max(200),
  // Sprint 2 (auditoria do site, A3): data e horário deixam de ser opcionais
  // na fronteira de rede. O horário decide a tarifa (dia/noite) — sem ele o
  // cliente escolhia a tarifa mandando `periodo` à mão. O trigger do banco
  // (migration 0014) deriva o período do horário; aqui só garantimos que ele
  // existe. Data: não pode ser anterior a hoje (relógio de Maranhão).
  data_viagem: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data da viagem.")
    .refine((d) => d >= hojeEmMaranhao(), "A data da viagem já passou."),
  hora: z.string().regex(HORA_REGEX, "Informe o horário da viagem (HH:MM)."),
  periodo: z.enum(["dia", "noite"]),
  carro: z.enum(["pequeno", "grande"]),
  passageiros: z.number().int().min(1).max(20),
  embarque_local: z.string().max(300).nullable(),
  observacoes: z.string().max(2000).nullable(),
  contato_nome: z.string().max(120).nullable(),
  // Sem nullable: esta é a fronteira de rede de verdade (chamável direto,
  // sem passar pelo checkout) — exigir WhatsApp aqui também, não só em
  // dados.ts, que só protege o caminho que passa pela UI.
  contato_telefone: z
    .string()
    .max(40)
    .refine((v) => v.replace(/\D/g, "").length >= 10, "Informe um WhatsApp válido (com DDD)."),
});

export const vpsCriarReservas = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ itens: z.array(reserva).min(1).max(20) }).parse(data))
  .handler(async ({ data }): Promise<AgendamentoRow[]> => {
    const ctx = await contexto();
    // Com sessão, a reserva fica na conta. Sem sessão (P1 item 6), entra como
    // visitante: user_id NULL, nome e WhatsApp obrigatórios e limite por IP.
    const usuario = await ctx.usuarioOpcional();
    let ipHash: string | null = null;
    if (!usuario) {
      if (data.itens.some((i) => (i.contato_nome ?? "").trim().length < 2)) {
        throw new Error("Informe seu nome para finalizar a reserva.");
      }
      const { hashDoIpDoPedido } = await import("./ip.server");
      ipHash = hashDoIpDoPedido();
      const [uso] = await ctx.sql<{ do_ip: number; total: number }[]>`
        SELECT count(*) FILTER (WHERE ip_hash = ${ipHash})::int AS do_ip, count(*)::int AS total
          FROM public.agendamentos
         WHERE user_id IS NULL AND created_at > now() - interval '1 hour'
      `;
      const novos = data.itens.length;
      if (
        uso &&
        (uso.do_ip + novos > LIMITE_VISITANTE_POR_IP_HORA ||
          uso.total + novos > LIMITE_VISITANTE_GLOBAL_HORA)
      ) {
        console.warn(
          JSON.stringify({ tipo: "reserva_visitante_limite", do_ip: uso.do_ip, total: uso.total }),
        );
        throw new Error(
          "Recebemos muitas reservas seguidas. Tente de novo mais tarde ou fale com a gente pelo WhatsApp.",
        );
      }
    }
    // Transação: ou todos os itens do carrinho viram agendamento, ou nenhum.
    // Sem isso, uma falha no meio do laço (ex.: uma rota foi desativada entre
    // um item e outro) deixava reservas parciais gravadas — e como o cliente
    // via a operação inteira como erro, tentar de novo duplicava as que já
    // tinham entrado. Espelha o que o insert em lote do Supabase já faz de
    // graça (uma única instrução SQL é atômica por padrão).
    const criados = await ctx.sql
      .begin(async (sql) => {
        const linhasCriadas: AgendamentoRow[] = [];
        for (const item of data.itens) {
          // O valor NÃO vem do cliente: o trigger agendamentos_valor_oficial calcula.
          const linhas = await sql<AgendamentoRow[]>`
          INSERT INTO public.agendamentos
            (user_id, rota_id, trecho, data_viagem, hora, periodo, carro, passageiros,
             embarque_local, observacoes, contato_nome, contato_telefone, ip_hash)
          VALUES (${usuario?.id ?? null}, ${item.rota_id}, ${item.trecho}, ${item.data_viagem},
                  ${item.hora}, ${item.periodo}, ${item.carro}, ${item.passageiros},
                  ${item.embarque_local}, ${item.observacoes},
                  ${item.contato_nome?.trim() || null}, ${item.contato_telefone}, ${ipHash})
          RETURNING *
        `;
          if (linhas[0]) linhasCriadas.push(linhas[0]);
        }
        return linhasCriadas;
      })
      .catch((erro: unknown) => {
        // ux_agendamentos_sem_duplicata (migration 0018): a mesma reserva ativa já existe.
        if (erro instanceof Error && "code" in erro && erro.code === "23505") {
          throw new Error(
            usuario
              ? "Você já tem uma reserva para esse trecho, data, horário e carro — confira em Minhas viagens."
              : "Já existe uma reserva com esse WhatsApp para esse trecho, data, horário e carro. Fale com a gente pelo WhatsApp se precisar mudar algo.",
          );
        }
        throw erro;
      });

    // Fora da transação e sem await: uma falha ou lentidão criando o pedido
    // de despacho nunca pode travar nem reverter o checkout do cliente
    // aqui. Ver despacho-sync.server.ts (insert direto na mesma base desde
    // a fusão — antes disso era uma chamada HTTP pro car-fleet-co, quando
    // ainda eram dois apps separados). Import dinâmico (não top-level) pelo
    // mesmo motivo de auth.server/db.server acima: é um módulo *.server.ts,
    // só deve existir no bundle do servidor.
    void import("./despacho-sync.server").then(({ criarPedidoDespacho }) => {
      for (const agendamento of criados) {
        void criarPedidoDespacho(ctx.sql, agendamento, usuario).catch((erro: unknown) => {
          console.error("[despacho-sync] falha ao criar pedido do despacho:", erro);
        });
      }
    });

    return criados;
  });

/** Reserva sem conta (P1 item 6): limite por aparelho e no site todo, por
 * hora, contando itens do carrinho. Uma família reserva ida e volta, talvez
 * mais um trecho; passou disso é robô ou erro. */
const LIMITE_VISITANTE_POR_IP_HORA = 10;
const LIMITE_VISITANTE_GLOBAL_HORA = 100;

// Aviso não-bloqueante de possível conflito de agenda (mesmo carro, mesma
// data, já reservado por outra pessoa) — ver disponibilidade.functions.ts
// pro equivalente do lado Supabase e a explicação de por que é um aviso e
// não uma trava rígida.
export const vpsContarMesmoCarroData = createServerFn({ method: "GET" })
  .inputValidator((data) =>
    z.object({ carro: z.enum(["pequeno", "grande"]), data: z.string().min(1) }).parse(data),
  )
  .handler(async ({ data }): Promise<number> => {
    const ctx = await contexto();
    await ctx.usuario(); // exige sessão, não precisa ser admin
    const linhas = await ctx.sql<{ total: string }[]>`
      SELECT count(*)::text AS total
        FROM public.agendamentos
       WHERE carro = ${data.carro}
         AND data_viagem = ${data.data}
         AND status IN ('pendente', 'confirmado')
    `;
    return Number(linhas[0]?.total ?? 0);
  });

export const vpsAtualizarStatus = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(["pendente", "confirmado", "concluido", "cancelado"]),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const ctx = await contexto();
    const admin = await ctx.admin();
    // Achado revisando integridade do schema: esta função aceitava
    // qualquer status vindo do admin sem validar a transição — dava pra
    // "desconcluir" uma viagem de volta pra pendente ou pular direto pra
    // cancelado sem querer. Mesmo padrão de vpsTransicionarStatusPedido
    // (ver transicaoValidaAgendamento em @/lib/status), com FOR UPDATE pra
    // evitar duas mudanças de status concorrentes lendo o mesmo "antes".
    let statusAnterior: StatusAgendamento | null = null;
    await ctx.sql.begin(async (sql) => {
      const [antes] = await sql<{ status: StatusAgendamento }[]>`
        SELECT status FROM public.agendamentos WHERE id = ${data.id} FOR UPDATE
      `;
      if (!antes) throw new Error("Agendamento não encontrado.");
      if (!transicaoValidaAgendamento(antes.status, data.status)) {
        throw new Error(`Transição inválida: ${antes.status} → ${data.status}`);
      }
      await sql`UPDATE public.agendamentos SET status = ${data.status} WHERE id = ${data.id}`;
      statusAnterior = antes.status;
    });
    await ctx.auditar(admin, {
      acao: "status",
      entidade: "agendamento",
      entidadeId: data.id,
      resumo: `Agendamento: ${statusAnterior ?? "?"} → ${data.status}`,
      antes: { status: statusAnterior },
      depois: { status: data.status },
    });
    return { ok: true };
  });

/** Lança no despacho a reserva que ficou sem pedido (a criação automática
 * roda fora da transação da reserva e pode falhar). Reaproveita a mesma
 * criarPedidoDespacho, que é idempotente: chamar duas vezes não duplica. */
export const vpsGerarPedidoDaReserva = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data }): Promise<{ pedidoId: number }> => {
    const ctx = await contexto();
    const admin = await ctx.admin();
    const [reserva] = await ctx.sql<AgendamentoRow[]>`
      SELECT * FROM public.agendamentos WHERE id = ${data.id}
    `;
    if (!reserva) throw new Error("Reserva não encontrada.");
    if (reserva.pedido_id) return { pedidoId: Number(reserva.pedido_id) };
    if (reserva.status === "cancelado")
      throw new Error("Reserva cancelada não vai para o despacho.");
    const [dono] = reserva.user_id
      ? await ctx.sql<
          { nome: string }[]
        >`SELECT nome FROM public.usuarios WHERE id = ${reserva.user_id}`
      : [];
    const { criarPedidoDespacho } = await import("./despacho-sync.server");
    await criarPedidoDespacho(ctx.sql, reserva, dono ?? null);
    const [depois] = await ctx.sql<{ pedido_id: number | null }[]>`
      SELECT pedido_id FROM public.agendamentos WHERE id = ${data.id}
    `;
    if (!depois?.pedido_id)
      throw new Error("Não foi possível criar o pedido. Confira a rota da reserva.");
    await ctx.auditar(admin, {
      acao: "criar",
      entidade: "pedido",
      entidadeId: String(depois.pedido_id),
      resumo: `Pedido #${depois.pedido_id} lançado a partir da reserva do site`,
      antes: null,
      depois: { agendamento_id: data.id },
    });
    return { pedidoId: Number(depois.pedido_id) };
  });

export const vpsRemoverAgendamento = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    const ctx = await contexto();
    const admin = await ctx.admin();
    const [removido] = await ctx.sql<
      { trecho: string; status: string; contato_nome: string | null; data_viagem: string | null }[]
    >`
      DELETE FROM public.agendamentos WHERE id = ${data.id}
      RETURNING trecho, status, contato_nome, data_viagem
    `;
    if (removido) {
      await ctx.auditar(admin, {
        acao: "remover",
        entidade: "agendamento",
        entidadeId: data.id,
        resumo: `Agendamento removido: ${removido.trecho} (${removido.contato_nome ?? "sem nome"})`,
        antes: { ...removido },
      });
    }
    return { ok: true };
  });

// -------------------------------------------------------------- conteúdo
// Sem sessão — conteudo_site é 100% público no Supabase também (GRANT
// SELECT ON conteudo_site TO anon, sem policy restritiva). Chamada por
// conteudo.functions.ts::listConteudo — mesmo bug de
// vpsListRotasPublicas: sem isto, todo texto/imagem editado no admin não
// aparecia em lugar nenhum do site público, só o texto padrão hardcoded.
export const vpsListConteudoPublico = createServerFn({ method: "GET" }).handler(
  async (): Promise<ConteudoBloco[]> => {
    const { sql } = await import("./db.server");
    return sql()<ConteudoBloco[]>`
      SELECT id, chave, secao, titulo, texto, imagem, ordem
        FROM public.conteudo_site ORDER BY ordem ASC
    `.then((linhas) => [...linhas]);
  },
);

export const vpsListConteudoAdmin = createServerFn({ method: "GET" }).handler(
  async (): Promise<ConteudoBloco[]> => {
    const ctx = await contexto();
    await ctx.admin();
    return ctx.sql<ConteudoBloco[]>`
      SELECT id, chave, secao, titulo, texto, imagem, ordem
        FROM public.conteudo_site ORDER BY ordem ASC
    `.then((linhas) => [...linhas]);
  },
);

export const vpsCriarBloco = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ chave: z.string().min(1).max(120) }).parse(data))
  .handler(async ({ data }) => {
    const ctx = await contexto();
    const admin = await ctx.admin();
    const [criado] = await ctx.sql<{ id: string }[]>`
      INSERT INTO public.conteudo_site (chave, secao) VALUES (${data.chave}, 'geral') RETURNING id
    `;
    await ctx.auditar(admin, {
      acao: "criar",
      entidade: "conteudo",
      entidadeId: criado?.id,
      resumo: `Bloco de conteúdo criado: ${data.chave}`,
    });
    return { ok: true };
  });

const blocoEditado = z.object({
  id: z.string().uuid(),
  titulo: z.string().max(300),
  texto: z.string().max(8000),
  imagem: z.string().max(2000),
  ordem: z.number().int().min(0).max(9999),
});

export const vpsSalvarBloco = createServerFn({ method: "POST" })
  .inputValidator((data) => blocoEditado.parse(data))
  .handler(async ({ data }) => {
    const ctx = await contexto();
    const admin = await ctx.admin();
    // Ver comentário em vpsSalvarRota — mesmo achado de upload órfão.
    const [antes] = await ctx.sql<
      { chave: string; titulo: string; texto: string; imagem: string; ordem: number }[]
    >`
      SELECT chave, titulo, texto, imagem, ordem FROM public.conteudo_site WHERE id = ${data.id}
    `;
    await ctx.sql`
      UPDATE public.conteudo_site
         SET titulo = ${data.titulo}, texto = ${data.texto},
             imagem = ${data.imagem}, ordem = ${data.ordem}
       WHERE id = ${data.id}
    `;
    if (antes && antes.imagem !== data.imagem) {
      void import("./uploads.server").then(({ removerUploadSeForUm }) =>
        removerUploadSeForUm(antes.imagem),
      );
    }
    if (antes) {
      const diff = diferencaCampos(antes, data, ["titulo", "texto", "imagem", "ordem"]);
      if (!semMudancas(diff)) {
        await ctx.auditar(admin, {
          acao: "editar",
          entidade: "conteudo",
          entidadeId: data.id,
          resumo: `Bloco "${antes.chave}": alterou ${Object.keys(diff.antes).join(", ")}`,
          ...diff,
        });
      }
    }
    return { ok: true };
  });

export const vpsRemoverBloco = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    const ctx = await contexto();
    const admin = await ctx.admin();
    const [removido] = await ctx.sql<{ imagem: string; chave: string }[]>`
      DELETE FROM public.conteudo_site WHERE id = ${data.id} RETURNING imagem, chave
    `;
    if (removido) {
      await ctx.auditar(admin, {
        acao: "remover",
        entidade: "conteudo",
        entidadeId: data.id,
        resumo: `Bloco de conteúdo removido: ${removido.chave}`,
      });
      void import("./uploads.server").then(({ removerUploadSeForUm }) =>
        removerUploadSeForUm(removido.imagem),
      );
    }
    return { ok: true };
  });

// ---------------------------------------------------------------- frota
const COLUNAS_VEICULO =
  "id, nome, modelo, passageiros, bagagem, categoria, capacidade_passageiros, malas, placa, foto, itens, ordem, ativo";

export const vpsListFrotaVeiculosAdmin = createServerFn({ method: "GET" }).handler(
  async (): Promise<VeiculoFrotaRow[]> => {
    const ctx = await contexto();
    await ctx.admin();
    return ctx.sql<VeiculoFrotaRow[]>`
      SELECT ${ctx.sql.unsafe(COLUNAS_VEICULO)} FROM public.frota_veiculos ORDER BY ordem
    `.then((linhas) => [...linhas]);
  },
);

// Sem sessão — mesmo nível de acesso público que a policy "Veículos ativos
// públicos" já dá no Supabase. Chamada por frota.functions.ts::listFrotaVeiculos.
export const vpsListFrotaVeiculosPublicos = createServerFn({ method: "GET" }).handler(
  async (): Promise<VeiculoFrotaRow[]> => {
    const { sql } = await import("./db.server");
    const db = sql();
    return db<VeiculoFrotaRow[]>`
      SELECT ${db.unsafe(COLUNAS_VEICULO)} FROM public.frota_veiculos WHERE ativo ORDER BY ordem
    `.then((linhas) => [...linhas]);
  },
);

const veiculoInput = z.object({
  nome: z.string().min(1).max(120),
  modelo: z.string().max(200).default(""),
  // Sprint 3: número e categoria no lugar do texto livre. O texto que o site
  // exibe ("Até 4 passageiros") é composto aqui no servidor a partir deles.
  categoria: z.enum(["pequeno", "grande"]).nullable().default(null),
  capacidade_passageiros: z.number().int().min(1).max(20).nullable().default(null),
  malas: z.number().int().min(0).max(30).nullable().default(null),
  placa: z.string().trim().max(12).nullable().default(null),
  foto: z.string().max(2000).default(""),
  itens: z.array(z.string().max(200)).max(20).default([]),
  ordem: z.number().int().min(0).max(9999).default(0),
});

export const vpsCriarVeiculoFrota = createServerFn({ method: "POST" })
  .inputValidator((data) => veiculoInput.parse(data))
  .handler(async ({ data }) => {
    const ctx = await contexto();
    const admin = await ctx.admin();
    // Entra OCULTO (ativo = false): antes o padrão da coluna era visível, e
    // um veículo recém-criado sem foto virava o quadrado preto no site
    // (auditoria do site, item 4). Só fica visível ao salvar com tudo
    // preenchido (ver vpsSalvarVeiculoFrota).
    const [criado] = await ctx.sql<{ id: string }[]>`
      INSERT INTO public.frota_veiculos
        (nome, modelo, passageiros, bagagem, categoria, capacidade_passageiros, malas, placa,
         foto, itens, ordem, ativo)
      VALUES (${data.nome}, ${data.modelo},
              ${data.capacidade_passageiros ? textoPassageiros(data.capacidade_passageiros) : ""},
              ${data.malas !== null ? textoMalas(data.malas) : ""},
              ${data.categoria}, ${data.capacidade_passageiros}, ${data.malas}, ${data.placa},
              ${data.foto}, ${data.itens}, ${data.ordem}, false)
      RETURNING id
    `;
    await ctx.auditar(admin, {
      acao: "criar",
      entidade: "frota",
      entidadeId: criado?.id,
      resumo: `Veículo criado: ${data.nome}`,
    });
    return { ok: true };
  });

export const vpsSalvarVeiculoFrota = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    veiculoInput
      .extend({ id: z.string().uuid(), ativo: z.boolean() })
      .superRefine((d, ctx) => {
        // Veículo VISÍVEL precisa estar completo — senão é o quadrado preto
        // do site. Rascunho (ativo = false) pode estar pela metade.
        if (!d.ativo) return;
        const falta = faltandoParaPublicarVeiculo(d);
        if (falta.length) {
          ctx.addIssue({
            code: "custom",
            message: `Para deixar o veículo visível falta: ${falta.join(", ")}.`,
          });
        }
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const ctx = await contexto();
    const admin = await ctx.admin();
    // Ver comentário em vpsSalvarRota — mesmo achado de upload órfão.
    const [antes] = await ctx.sql<Record<string, unknown>[]>`
      SELECT nome, modelo, passageiros, bagagem, categoria, capacidade_passageiros, malas, placa,
             foto, itens, ordem, ativo
        FROM public.frota_veiculos WHERE id = ${data.id}
    `;
    // Texto exibido no site: composto dos números; sem número (veículo antigo
    // editado só em outros campos) mantém o texto que já estava.
    const passageirosTxt = data.capacidade_passageiros
      ? textoPassageiros(data.capacidade_passageiros)
      : String(antes?.["passageiros"] ?? "");
    const bagagemTxt =
      data.malas !== null ? textoMalas(data.malas) : String(antes?.["bagagem"] ?? "");
    await ctx.sql`
      UPDATE public.frota_veiculos
         SET nome = ${data.nome}, modelo = ${data.modelo}, passageiros = ${passageirosTxt},
             bagagem = ${bagagemTxt}, categoria = ${data.categoria},
             capacidade_passageiros = ${data.capacidade_passageiros}, malas = ${data.malas},
             placa = ${data.placa}, foto = ${data.foto}, itens = ${data.itens},
             ordem = ${data.ordem}, ativo = ${data.ativo}
       WHERE id = ${data.id}
    `;
    if (antes && antes["foto"] !== data.foto) {
      void import("./uploads.server").then(({ removerUploadSeForUm }) =>
        removerUploadSeForUm(antes["foto"] as string),
      );
    }
    if (antes) {
      const diff = diferencaCampos(antes, data, [
        "nome",
        "modelo",
        "categoria",
        "capacidade_passageiros",
        "malas",
        "placa",
        "foto",
        "itens",
        "ordem",
        "ativo",
      ]);
      if (!semMudancas(diff)) {
        await ctx.auditar(admin, {
          acao: "editar",
          entidade: "frota",
          entidadeId: data.id,
          resumo: `Veículo ${data.nome}: alterou ${Object.keys(diff.antes).join(", ")}`,
          ...diff,
        });
      }
    }
    return { ok: true };
  });

export const vpsRemoverVeiculoFrota = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    const ctx = await contexto();
    const admin = await ctx.admin();
    const [removido] = await ctx.sql<{ foto: string; nome: string }[]>`
      DELETE FROM public.frota_veiculos WHERE id = ${data.id} RETURNING foto, nome
    `;
    if (removido) {
      await ctx.auditar(admin, {
        acao: "remover",
        entidade: "frota",
        entidadeId: data.id,
        resumo: `Veículo removido: ${removido.nome}`,
      });
      void import("./uploads.server").then(({ removerUploadSeForUm }) =>
        removerUploadSeForUm(removido.foto),
      );
    }
    return { ok: true };
  });

export const vpsListFrotaGaleriaAdmin = createServerFn({ method: "GET" }).handler(
  async (): Promise<FotoGaleriaRow[]> => {
    const ctx = await contexto();
    await ctx.admin();
    return ctx.sql<FotoGaleriaRow[]>`
      SELECT id, foto, alt, ordem, ativo FROM public.frota_galeria ORDER BY ordem
    `.then((linhas) => [...linhas]);
  },
);

// Sem sessão — equivalente público. Chamada por frota.functions.ts::listFrotaGaleria.
export const vpsListFrotaGaleriaPublica = createServerFn({ method: "GET" }).handler(
  async (): Promise<FotoGaleriaRow[]> => {
    const { sql } = await import("./db.server");
    return sql()<FotoGaleriaRow[]>`
      SELECT id, foto, alt, ordem, ativo FROM public.frota_galeria WHERE ativo ORDER BY ordem
    `.then((linhas) => [...linhas]);
  },
);

const fotoGaleriaInput = z.object({
  foto: z.string().min(1).max(2000),
  alt: z.string().max(300).default(""),
  ordem: z.number().int().min(0).max(9999).default(0),
});

export const vpsCriarFotoGaleria = createServerFn({ method: "POST" })
  .inputValidator((data) => fotoGaleriaInput.parse(data))
  .handler(async ({ data }) => {
    const ctx = await contexto();
    const admin = await ctx.admin();
    const [criada] = await ctx.sql<{ id: string }[]>`
      INSERT INTO public.frota_galeria (foto, alt, ordem)
      VALUES (${data.foto}, ${data.alt}, ${data.ordem}) RETURNING id
    `;
    await ctx.auditar(admin, {
      acao: "criar",
      entidade: "galeria",
      entidadeId: criada?.id,
      resumo: "Foto adicionada à galeria da frota",
    });
    return { ok: true };
  });

export const vpsSalvarFotoGaleria = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    fotoGaleriaInput.extend({ id: z.string().uuid(), ativo: z.boolean() }).parse(data),
  )
  .handler(async ({ data }) => {
    const ctx = await contexto();
    const admin = await ctx.admin();
    // Ver comentário em vpsSalvarRota — mesmo achado de upload órfão.
    const [antes] = await ctx.sql<Record<string, unknown>[]>`
      SELECT foto, alt, ordem, ativo FROM public.frota_galeria WHERE id = ${data.id}
    `;
    await ctx.sql`
      UPDATE public.frota_galeria
         SET foto = ${data.foto}, alt = ${data.alt}, ordem = ${data.ordem}, ativo = ${data.ativo}
       WHERE id = ${data.id}
    `;
    if (antes && antes["foto"] !== data.foto) {
      void import("./uploads.server").then(({ removerUploadSeForUm }) =>
        removerUploadSeForUm(antes["foto"] as string),
      );
    }
    if (antes) {
      const diff = diferencaCampos(antes, data, ["foto", "alt", "ordem", "ativo"]);
      if (!semMudancas(diff)) {
        await ctx.auditar(admin, {
          acao: "editar",
          entidade: "galeria",
          entidadeId: data.id,
          resumo: `Foto da galeria: alterou ${Object.keys(diff.antes).join(", ")}`,
          ...diff,
        });
      }
    }
    return { ok: true };
  });

export const vpsRemoverFotoGaleria = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    const ctx = await contexto();
    const admin = await ctx.admin();
    const [removida] = await ctx.sql<{ foto: string }[]>`
      DELETE FROM public.frota_galeria WHERE id = ${data.id} RETURNING foto
    `;
    if (removida) {
      await ctx.auditar(admin, {
        acao: "remover",
        entidade: "galeria",
        entidadeId: data.id,
        resumo: "Foto removida da galeria da frota",
      });
      void import("./uploads.server").then(({ removerUploadSeForUm }) =>
        removerUploadSeForUm(removida.foto),
      );
    }
    return { ok: true };
  });

// ------------------------------------------------------ usuários e acessos
export const vpsListUsuarios = createServerFn({ method: "GET" }).handler(
  async (): Promise<UsuarioAdmin[]> => {
    const ctx = await contexto();
    await ctx.admin();
    const linhas = await ctx.sql<
      {
        id: string;
        email: string;
        nome: string;
        telefone: string;
        criadoEm: string;
        ultimoAcesso: string | null;
        admin: boolean;
        motorista: boolean;
        agendamentos: string;
      }[]
    >`
      SELECT u.id, u.email, u.nome, u.telefone,
             u.created_at AS "criadoEm", u.ultimo_acesso AS "ultimoAcesso", u.admin, u.motorista,
             count(a.id) AS agendamentos
        FROM public.usuarios u
        LEFT JOIN public.agendamentos a ON a.user_id = u.id
       GROUP BY u.id
       ORDER BY u.created_at DESC
    `;
    return linhas.map((l) => ({
      id: l.id,
      email: l.email,
      nome: l.nome,
      telefone: l.telefone,
      criadoEm: l.criadoEm,
      ultimoAcesso: l.ultimoAcesso,
      confirmado: true, // não há confirmação por e-mail no deploy próprio
      isAdmin: l.admin,
      isMotorista: l.motorista,
      agendamentos: Number(l.agendamentos),
    }));
  },
);

export const vpsDefinirAdmin = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ userId: z.string().uuid(), admin: z.boolean() }).parse(data))
  .handler(async ({ data }) => {
    const ctx = await contexto();
    const atual = await ctx.admin();
    if (atual.id === data.userId && !data.admin) {
      throw new Error("Você não pode remover seu próprio acesso de administrador.");
    }
    const [alvo] = await ctx.sql<{ email: string }[]>`
      UPDATE public.usuarios SET admin = ${data.admin} WHERE id = ${data.userId} RETURNING email
    `;
    registrarAuditoria({
      acao: data.admin ? "promover_admin" : "remover_admin",
      atorId: atual.id,
      atorEmail: atual.email,
      alvoId: data.userId,
    });
    await ctx.auditar(atual, {
      acao: data.admin ? "promover_admin" : "remover_admin",
      entidade: "usuario",
      entidadeId: data.userId,
      resumo: `${data.admin ? "Promoveu a administrador" : "Removeu de administrador"}: ${alvo?.email ?? data.userId}`,
      antes: { admin: !data.admin },
      depois: { admin: data.admin },
    });
    return { ok: true };
  });

export const vpsDefinirMotorista = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z.object({ userId: z.string().uuid(), motorista: z.boolean() }).parse(data),
  )
  .handler(async ({ data }) => {
    const ctx = await contexto();
    const atual = await ctx.admin();
    // Mesma proteção de vpsDefinirAdmin, por consistência — achado
    // revisando autorização: esta função não tinha nenhuma, embora não seja
    // tão grave (tirar "motorista" não tira acesso ao /admin).
    if (atual.id === data.userId && !data.motorista) {
      throw new Error("Você não pode remover seu próprio acesso de motorista.");
    }
    let emailAlvo: string | undefined;
    await ctx.sql.begin(async (sql) => {
      const [alvo] = await sql<{ email: string }[]>`
        UPDATE public.usuarios SET motorista = ${data.motorista} WHERE id = ${data.userId} RETURNING email
      `;
      emailAlvo = alvo?.email;
      // Achado revisando integridade do schema: nada garantia que
      // fornecedores.user_id só apontasse pra usuários com motorista=true —
      // remover o papel aqui deixava um cadastro de fornecedor "órfão",
      // ainda ativo e ainda logável, apontando pra alguém que a tela de
      // Usuários já não mostra mais como motorista. Mesmo tratamento que
      // vpsRemoverMotorista já dá (desativa + revoga o acesso, preserva
      // histórico em vez de apagar a linha).
      if (!data.motorista) {
        await sql`
          UPDATE public.fornecedores SET ativo = false, user_id = NULL WHERE user_id = ${data.userId}
        `;
      }
    });
    registrarAuditoria({
      acao: data.motorista ? "promover_motorista" : "remover_motorista",
      atorId: atual.id,
      atorEmail: atual.email,
      alvoId: data.userId,
    });
    await ctx.auditar(atual, {
      acao: data.motorista ? "promover_motorista" : "remover_motorista",
      entidade: "usuario",
      entidadeId: data.userId,
      resumo: `${data.motorista ? "Deu acesso de motorista a" : "Tirou acesso de motorista de"}: ${emailAlvo ?? data.userId}`,
      antes: { motorista: !data.motorista },
      depois: { motorista: data.motorista },
    });
    return { ok: true };
  });

export const vpsRedefinirSenha = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        userId: z.string().uuid(),
        senha: z.string().max(72).refine(senhaForte, SENHA_REGRA_TEXTO),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const ctx = await contexto();
    const admin = await ctx.admin();
    const { hashSenha } = await import("./auth.server");
    const hash = await hashSenha(data.senha);
    const [alvo] = await ctx.sql<{ email: string }[]>`
      UPDATE public.usuarios SET senha_hash = ${hash} WHERE id = ${data.userId} RETURNING email
    `;
    // Sessões antigas caem: quem teve a senha trocada precisa entrar de novo.
    await ctx.sql`DELETE FROM public.sessoes WHERE user_id = ${data.userId}`;
    registrarAuditoria({
      acao: "redefinir_senha",
      atorId: admin.id,
      atorEmail: admin.email,
      alvoId: data.userId,
    });
    // Nunca a senha nem o hash — só o fato de ter sido redefinida.
    await ctx.auditar(admin, {
      acao: "redefinir_senha",
      entidade: "usuario",
      entidadeId: data.userId,
      resumo: `Redefiniu a senha de: ${alvo?.email ?? data.userId}`,
    });
    return { ok: true };
  });

// ---------------------------------------------------------------- auditoria
const filtroAuditoria = z.object({
  entidade: z.string().max(60).optional(),
  busca: z.string().max(100).optional(),
  limite: z.number().int().min(1).max(500).default(200),
});

export const vpsListarAuditoria = createServerFn({ method: "GET" })
  .inputValidator((data) => filtroAuditoria.parse(data ?? {}))
  .handler(async ({ data }): Promise<AuditoriaRow[]> => {
    const ctx = await contexto();
    await ctx.admin();
    const sql = ctx.sql;
    let cond = sql`TRUE`;
    if (data.entidade) cond = sql`${cond} AND entidade = ${data.entidade}`;
    if (data.busca) {
      const termo = "%" + data.busca + "%";
      cond = sql`${cond} AND (resumo ILIKE ${termo} OR usuario_email ILIKE ${termo})`;
    }
    return sql<AuditoriaRow[]>`
      SELECT id, quando, usuario_email, acao, entidade, entidade_id, resumo, antes, depois
        FROM public.auditoria
       WHERE ${cond}
       ORDER BY quando DESC, id DESC
       LIMIT ${data.limite}
    `.then((linhas) => [...linhas]);
  });
