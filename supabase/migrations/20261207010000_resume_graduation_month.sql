-- =============================================================================
-- Mês de formatura e período atual. Muitos estágios pedem tempo mínimo até a
-- formatura ("previsão de formação de, no mínimo, 12 meses") ou um período
-- ("a partir do 3º período"): só o ano não basta para comparar. Os dois vêm
-- do currículo quando ele diz, e a pessoa corrige em "Corrigir".
--
-- Para desfazer:
--   alter table public.resumes drop column if exists current_period,
--     drop column if exists graduation_month;
-- =============================================================================
alter table public.resumes
  add column if not exists graduation_month smallint check (graduation_month between 1 and 12),
  add column if not exists current_period smallint check (current_period between 1 and 20);

comment on column public.resumes.graduation_month is 'Mês da formatura (1 a 12), junto de graduation_year.';
comment on column public.resumes.current_period is 'Período ou semestre que a pessoa está cursando agora.';

-- O currículo continua com as políticas de RLS da tabela: cada pessoa só lê e muda o próprio.
