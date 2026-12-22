// IP de quem chamou, só para limitar abuso em rotas públicas (lead, reserva
// sem conta). Nunca é gravado: só o HMAC dele, com o segredo do app — um hash
// simples daria para reverter por força bruta (o espaço de IPv4 é pequeno).
import { createHmac } from "node:crypto";
import { getRequestHeader } from "@tanstack/react-start/server";

/** Atrás do proxy (Caddy) o IP vem em x-forwarded-for, que o Caddy sobrescreve. */
export function ipDoPedido(): string {
  const xff = getRequestHeader("x-forwarded-for");
  const primeiro = xff?.split(",")[0]?.trim();
  return primeiro || getRequestHeader("x-real-ip") || "desconhecido";
}

export function hashDoIpDoPedido(): string {
  return createHmac("sha256", process.env["SESSION_SECRET"] ?? "")
    .update(ipDoPedido())
    .digest("hex");
}
