// Trecho, valor e passageiros do pedido de despacho (auditoria do site, A6).
// Lógica pura, usada pelos formulários "Novo pedido" e "Editar pedido" do
// painel — testável sem banco.
import { periodoPelaHora } from "@/lib/periodo";

type RotaPrecos = {
  origem: string;
  destino: string;
  preco_pequeno: number;
  preco_grande: number | null;
  preco_pequeno_noite: number | null;
  preco_grande_noite: number | null;
};

/** Valor digitado em reais ("650", "1.600", "1600,00", "R$ 950") → inteiro.
 * Vazio → null. Texto que não é número → "invalido". Centavos arredondam:
 * o despacho trabalha em reais inteiros, como a tabela de preços. */
export function lerValorReais(texto: string): number | null | "invalido" {
  const limpo = texto.replace(/R\$/i, "").replace(/\s/g, "");
  if (!limpo) return null;
  // "1.600" e "1.600,50": ponto é milhar; vírgula é decimal.
  const normalizado = limpo.includes(",")
    ? limpo.replace(/\./g, "").replace(",", ".")
    : /^\d{1,3}(\.\d{3})+$/.test(limpo)
      ? limpo.replace(/\./g, "")
      : limpo;
  if (!/^\d+(\.\d+)?$/.test(normalizado)) return "invalido";
  const n = Math.round(Number(normalizado));
  return Number.isFinite(n) && n <= 1_000_000 ? n : "invalido";
}

/** Passageiros digitados → inteiro de 1 a 60; vazio → null. */
export function lerPassageiros(texto: string): number | null | "invalido" {
  const limpo = texto.trim();
  if (!limpo) return null;
  if (!/^\d+$/.test(limpo)) return "invalido";
  const n = Number(limpo);
  return n >= 1 && n <= 60 ? n : "invalido";
}

/** Preço da tabela para o carro e o horário do encontro (datetime-local,
 * "AAAA-MM-DDTHH:MM"). null quando a rota não tem preço para esse carro ou
 * período ("sob consulta"). */
export function valorDaTabela(
  rota: RotaPrecos,
  { carroGrande, dataHora }: { carroGrande: boolean; dataHora: string },
): number | null {
  const noite = periodoPelaHora(dataHora.slice(11, 16)) === "noite";
  if (carroGrande)
    return noite ? (rota.preco_grande_noite ?? rota.preco_grande) : rota.preco_grande;
  return noite ? (rota.preco_pequeno_noite ?? rota.preco_pequeno) : rota.preco_pequeno;
}

/** Cidade de atendimento: o lado que não é São Luís (mesma regra do pedido
 * criado a partir da reserva do site, em despacho-sync.server.ts). */
export function cidadeDaRota(rota: Pick<RotaPrecos, "origem" | "destino">): string {
  return rota.origem === "São Luís" ? rota.destino : rota.origem;
}
