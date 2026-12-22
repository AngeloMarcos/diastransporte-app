-- Pedido com rota, valor e passageiros (auditoria do site, A6 "Nova
-- corrida"): sem trecho e sem valor não dava para saber a receita do
-- despacho nem fazer relatório. Os três são opcionais — pedidos importados
-- de planilha ou de agência nem sempre trazem valor.
--
-- valor: em reais inteiros, igual a agendamentos.valor. É o valor cobrado do
-- cliente, não o repasse ao motorista (o painel do motorista não lê esta
-- coluna).

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS rota_id uuid REFERENCES public.rotas (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS valor integer,
  ADD COLUMN IF NOT EXISTS passageiros integer;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_pedidos_valor') THEN
    ALTER TABLE public.pedidos
      ADD CONSTRAINT ck_pedidos_valor CHECK (valor IS NULL OR valor >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_pedidos_passageiros') THEN
    ALTER TABLE public.pedidos
      ADD CONSTRAINT ck_pedidos_passageiros CHECK (passageiros IS NULL OR passageiros BETWEEN 1 AND 60);
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS ix_pedidos_rota ON public.pedidos (rota_id);

-- Pedidos que vieram de reservas do site já têm esses dados na reserva.
UPDATE public.pedidos p
   SET rota_id = COALESCE(p.rota_id, a.rota_id),
       valor = COALESCE(p.valor, a.valor),
       passageiros = COALESCE(p.passageiros, a.passageiros)
  FROM public.agendamentos a
 WHERE a.pedido_id = p.id
   AND (p.rota_id IS NULL OR p.valor IS NULL OR p.passageiros IS NULL);
