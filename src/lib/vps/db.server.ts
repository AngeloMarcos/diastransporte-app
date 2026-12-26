// Pool Postgres do deploy próprio (VPS). Server-only: nunca importe do cliente.
// A connection string usada aqui é a da role de APP (CRUD). As migrations
// rodam com a role de DDL, via scripts em db/ (fora do runtime).
import postgres from "postgres";

let _sql: ReturnType<typeof postgres> | undefined;

export function sql() {
  if (!_sql) {
    const url = process.env["DATABASE_URL"];
    if (!url) throw new Error("DATABASE_URL não configurada no servidor.");
    _sql = postgres(url, {
      max: Number(process.env["DATABASE_POOL_MAX"] ?? 10),
      idle_timeout: 30,
      connect_timeout: 10,
      // Postgres em rede interna do Docker não usa TLS; use ?sslmode=require na URL quando precisar.
      onnotice: () => {},
      // Coluna "date" (OID 1082) chega como texto "AAAA-MM-DD". Sem isto o
      // driver devolve Date: a tela "Minhas viagens" quebrava ao renderizar o
      // objeto e o pedido criado pela reserva ficava com a hora de "agora".
      types: {
        // bigint/bigserial (OID 20: pedidos.id, auditoria.id, count(*)) chega
        // como número. O driver devolvia texto ("2") e os validadores das
        // funções de pedido esperam número: "Abrir" pedido no painel ficava
        // carregando para sempre e status/motorista não mudavam. Os ids ficam
        // muito abaixo de 2^53, então Number() é exato.
        inteiroGrande: {
          to: 20,
          from: [20],
          serialize: (x: number | string) => String(x),
          parse: (x: string) => Number(x),
        },
        dataSemHora: {
          to: 1082,
          from: [1082],
          serialize: (x: string) => x,
          parse: (x: string) => x,
        },
      },
    });
  }
  return _sql;
}
