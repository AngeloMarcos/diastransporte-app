// Mensagens prontas do pedido para o WhatsApp (só links wa.me, sem API).
// Antes o despacho copiava à mão data, passageiro, embarque e voo para
// mandar ao motorista. Lógica pura, testável sem banco.

export type DadosCorridaMensagem = {
  id: number;
  data_hora_encontro: string;
  passageiro_nome: string;
  passageiro_telefone: string | null;
  passageiros: number | null;
  rota_trecho: string | null;
  cidade_atendimento: string;
  hotel: string | null;
  ponto_partida: string | null;
  ponto_chegada: string | null;
  numero_voo: string | null;
  observacao_motorista: string | null;
  categoria_nome: string | null;
};

/** "24/12/2026 às 14:30", sempre no relógio do Maranhão (UTC-3 fixo),
 * qualquer que seja o fuso do aparelho de quem abre o painel. */
export function dataHoraMaranhao(iso: string): string {
  const d = new Date(new Date(iso).getTime() - 3 * 60 * 60 * 1000);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} às ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

function linha(rotulo: string, valor: string | number | null | undefined): string | null {
  if (valor === null || valor === undefined || String(valor).trim() === "") return null;
  return `${rotulo}: ${String(valor).trim()}`;
}

export function mensagemParaMotorista(p: DadosCorridaMensagem, nomeMotorista: string): string {
  const primeiroNome = nomeMotorista.trim().split(/\s+/)[0] ?? "";
  return [
    `Olá${primeiroNome ? `, ${primeiroNome}` : ""}! Corrida da Dias Transporte (pedido #${p.id}):`,
    "",
    linha("Data", dataHoraMaranhao(p.data_hora_encontro)),
    linha("Trecho", p.rota_trecho ?? p.cidade_atendimento),
    linha("Passageiro", p.passageiro_nome),
    linha("WhatsApp do passageiro", p.passageiro_telefone),
    linha("Passageiros", p.passageiros),
    linha("Veículo", p.categoria_nome),
    linha("Embarque", p.ponto_partida ?? p.hotel),
    linha("Destino", p.ponto_chegada),
    linha("Voo", p.numero_voo),
    linha("Obs.", p.observacao_motorista),
    "",
    "Pode confirmar, por favor?",
  ]
    .filter((l): l is string => l !== null)
    .join("\n");
}

export function mensagemParaPassageiro(
  p: DadosCorridaMensagem,
  nomeMotorista: string | null,
): string {
  const primeiroNome = p.passageiro_nome.trim().split(/\s+/)[0] ?? "";
  return [
    `Olá${primeiroNome ? `, ${primeiroNome}` : ""}! Aqui é da Dias Transporte, sobre o seu transfer:`,
    "",
    linha("Data", dataHoraMaranhao(p.data_hora_encontro)),
    linha("Trecho", p.rota_trecho ?? p.cidade_atendimento),
    linha("Embarque", p.ponto_partida ?? p.hotel),
    linha("Motorista", nomeMotorista),
  ]
    .filter((l): l is string => l !== null)
    .join("\n");
}

/** Link wa.me com texto; null sem telefone. Número de até 11 dígitos ganha o 55. */
export function linkWhatsappComTexto(telefone: string | null, texto: string): string | null {
  const digitos = (telefone ?? "").replace(/\D/g, "");
  if (digitos.length < 10) return null;
  const comDdi = digitos.length <= 11 ? `55${digitos}` : digitos;
  return `https://wa.me/${comDdi}?text=${encodeURIComponent(texto)}`;
}

/** Confirmação da reserva do site para o cliente. data_viagem vem "AAAA-MM-DD". */
export function mensagemConfirmacaoReserva(a: {
  contato_nome: string | null;
  trecho: string;
  data_viagem: string | null;
  hora: string | null;
  passageiros: number;
}): string {
  const primeiroNome = (a.contato_nome ?? "").trim().split(/\s+/)[0] ?? "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(a.data_viagem ?? "");
  const data = m ? `${m[3]}/${m[2]}/${m[1]}` : "data a combinar";
  return [
    `Olá${primeiroNome ? `, ${primeiroNome}` : ""}! Aqui é da Dias Transporte.`,
    `Recebemos sua reserva: ${a.trecho}, ${data}${a.hora ? ` às ${a.hora}` : ""}, ${a.passageiros} passageiro(s).`,
    "Podemos confirmar? Se precisar ajustar algo, é só responder aqui.",
  ].join("\n");
}
