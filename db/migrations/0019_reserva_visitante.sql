-- Reserva como visitante (auditoria do site, P1 item 6): o cliente finaliza
-- o carrinho só com nome e WhatsApp, sem criar conta. A reserva entra com
-- user_id NULL — o mesmo formato das reservas antigas do seed.
--
-- ip_hash: HMAC do IP (nunca o IP), igual a public.leads, usado só para
-- limitar quantas reservas sem conta saem do mesmo aparelho por hora.

ALTER TABLE public.agendamentos ADD COLUMN IF NOT EXISTS ip_hash text;

CREATE INDEX IF NOT EXISTS ix_agendamentos_visitante_ip
  ON public.agendamentos (ip_hash, created_at DESC)
  WHERE user_id IS NULL;

-- ux_agendamentos_sem_duplicata (0018) só vale para quem tem conta. Para o
-- visitante, o WhatsApp (só os dígitos) faz o papel do usuário: o mesmo
-- número não reserva duas vezes o mesmo trecho, data, horário e carro.
CREATE UNIQUE INDEX IF NOT EXISTS ux_agendamentos_visitante_sem_duplicata
  ON public.agendamentos (
    (regexp_replace(contato_telefone, '\D', '', 'g')), rota_id, data_viagem, hora, carro
  )
  WHERE status <> 'cancelado'
    AND user_id IS NULL AND contato_telefone IS NOT NULL
    AND data_viagem IS NOT NULL AND hora IS NOT NULL;
