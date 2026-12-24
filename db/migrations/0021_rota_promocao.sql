-- Preço promocional por rota, só para reservas feitas pelo site.
-- Vale para o carro pequeno, de dia (o que o banner da home anuncia).
-- Corridas lançadas no painel (pedidos) continuam com a tabela normal:
-- o valor sugerido ali vem de preco_pequeno, não daqui.
-- NULL = sem promoção; a rota com valor aqui aparece no banner da home.
ALTER TABLE public.rotas
  ADD COLUMN IF NOT EXISTS preco_promocao integer
  CHECK (preco_promocao IS NULL OR preco_promocao > 0);

CREATE OR REPLACE FUNCTION public.agendamentos_calcular_valor()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  r public.rotas;
  h int;
BEGIN
  SELECT * INTO r FROM public.rotas WHERE id = NEW.rota_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rota informada não existe.';
  END IF;
  IF NOT r.ativo THEN
    RAISE EXCEPTION 'Rota indisponível para reserva.';
  END IF;

  IF NEW.hora IS NOT NULL AND NEW.hora ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]$' THEN
    h := split_part(NEW.hora, ':', 1)::int;
    NEW.periodo := CASE WHEN h >= 18 OR h < 5 THEN 'noite' ELSE 'dia' END;
  END IF;

  IF NEW.periodo NOT IN ('dia','noite') THEN
    RAISE EXCEPTION 'Período inválido: %', NEW.periodo;
  END IF;
  IF NEW.carro NOT IN ('pequeno','grande') THEN
    RAISE EXCEPTION 'Tipo de carro inválido: %', NEW.carro;
  END IF;

  IF NEW.carro = 'pequeno' THEN
    NEW.valor := CASE WHEN NEW.periodo = 'noite'
      THEN COALESCE(r.preco_pequeno_noite, r.preco_pequeno)
      ELSE COALESCE(r.preco_promocao, r.preco_pequeno) END;
  ELSE
    NEW.valor := CASE WHEN NEW.periodo = 'noite'
      THEN COALESCE(r.preco_grande_noite, r.preco_grande)
      ELSE r.preco_grande END;
  END IF;

  IF NEW.valor IS NOT NULL AND NEW.valor <= 0 THEN
    NEW.valor := NULL;
  END IF;

  RETURN NEW;
END;
$$;

-- Promoção pedida pelo dono (dez/2026): São Luís → Barreirinhas R$ 580 e
-- São Luís → Santo Amaro R$ 630. Só preenche se ainda estiver vazio.
UPDATE public.rotas SET preco_promocao = 580
 WHERE slug = 'sao-luis-barreirinhas' AND preco_promocao IS NULL;
UPDATE public.rotas SET preco_promocao = 630
 WHERE slug = 'sao-luis-santo-amaro' AND preco_promocao IS NULL;
