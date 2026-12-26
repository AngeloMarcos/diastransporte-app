import { describe, expect, it } from "vitest";
import {
  dataHoraMaranhao,
  linkWhatsappComTexto,
  mensagemConfirmacaoReserva,
  mensagemParaMotorista,
  mensagemParaPassageiro,
  type DadosCorridaMensagem,
} from "./pedido-whatsapp";

const pedido: DadosCorridaMensagem = {
  id: 42,
  data_hora_encontro: "2026-12-24T17:30:00.000Z",
  passageiro_nome: "Maria da Silva",
  passageiro_telefone: "(98) 99999-0000",
  passageiros: 3,
  rota_trecho: "São Luís → Barreirinhas",
  cidade_atendimento: "Barreirinhas",
  hotel: null,
  ponto_partida: "Aeroporto de São Luís",
  ponto_chegada: null,
  numero_voo: "G3 1234",
  observacao_motorista: "",
  categoria_nome: "Pequeno",
};

describe("pedido-whatsapp", () => {
  it("data no relógio do Maranhão", () => {
    expect(dataHoraMaranhao("2026-12-24T17:30:00.000Z")).toBe("24/12/2026 às 14:30");
    expect(dataHoraMaranhao("2026-12-25T01:00:00.000Z")).toBe("24/12/2026 às 22:00");
  });

  it("mensagem ao motorista leva o essencial e pula campos vazios", () => {
    const m = mensagemParaMotorista(pedido, "João Pereira");
    expect(m).toContain("Olá, João!");
    expect(m).toContain("pedido #42");
    expect(m).toContain("Data: 24/12/2026 às 14:30");
    expect(m).toContain("Trecho: São Luís → Barreirinhas");
    expect(m).toContain("Embarque: Aeroporto de São Luís");
    expect(m).toContain("Voo: G3 1234");
    expect(m).not.toContain("Destino:");
    expect(m).not.toContain("Obs.:");
  });

  it("mensagem ao passageiro cita o motorista quando houver", () => {
    expect(mensagemParaPassageiro(pedido, "João")).toContain("Motorista: João");
    expect(mensagemParaPassageiro(pedido, null)).not.toContain("Motorista:");
  });

  it("link wa.me com DDI e texto codificado; sem telefone, null", () => {
    expect(linkWhatsappComTexto("(98) 99999-0000", "oi tudo")).toBe(
      "https://wa.me/5598999990000?text=oi%20tudo",
    );
    expect(linkWhatsappComTexto(null, "x")).toBeNull();
    expect(linkWhatsappComTexto("123", "x")).toBeNull();
  });
});

describe("mensagemConfirmacaoReserva", () => {
  it("monta a confirmação com data dd/mm/aaaa", () => {
    const m = mensagemConfirmacaoReserva({
      contato_nome: "Ana Souza",
      trecho: "São Luís → Santo Amaro",
      data_viagem: "2027-01-10",
      hora: "08:00",
      passageiros: 2,
    });
    expect(m).toContain("Olá, Ana!");
    expect(m).toContain("São Luís → Santo Amaro, 10/01/2027 às 08:00, 2 passageiro(s)");
  });
  it("sem data diz 'data a combinar'", () => {
    const m = mensagemConfirmacaoReserva({
      contato_nome: null,
      trecho: "X → Y",
      data_viagem: null,
      hora: null,
      passageiros: 1,
    });
    expect(m).toContain("X → Y, data a combinar, 1 passageiro(s)");
  });
});
