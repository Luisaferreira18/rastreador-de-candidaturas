-- =============================================================================
-- Vagas sugeridas encerradas. Uma vaga "nova" pode fechar depois de sugerida:
-- o prazo passa, a Gupy tira do ar, o Lever ou o Greenhouse respondem 404.
-- A verificação marca closed_at e o motivo; a vaga continua guardada (nada é
-- apagado) e sai da lista "Novas". checked_at evita conferir a mesma vaga
-- mais de uma vez por dia.
--
-- Para desfazer:
--   drop index if exists public.job_leads_check_idx;
--   alter table public.job_leads drop column if exists checked_at,
--     drop column if exists closed_reason, drop column if exists closed_at;
-- =============================================================================
alter table public.job_leads
  add column if not exists closed_at timestamptz,
  add column if not exists closed_reason text
    check (closed_reason is null or closed_reason in ('prazo', 'fonte')),
  add column if not exists checked_at timestamptz;

comment on column public.job_leads.closed_at is 'Quando a vaga foi vista encerrada (prazo vencido ou fora do ar na fonte).';
comment on column public.job_leads.closed_reason is 'prazo: a data limite passou; fonte: a Gupy, o Lever ou o Greenhouse dizem que fechou.';
comment on column public.job_leads.checked_at is 'Última conferência na fonte.';

-- A verificação procura as novas ainda abertas, das menos conferidas primeiro.
create index if not exists job_leads_check_idx on public.job_leads (user_id, checked_at nulls first)
  where status = 'nova' and closed_at is null;

-- As políticas de RLS da tabela continuam valendo: cada pessoa só lê e muda as próprias vagas.
