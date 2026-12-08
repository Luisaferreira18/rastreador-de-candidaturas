-- =============================================================================
-- Registro de cada rodada do script do Google: quando rodou, o último erro e
-- a versão do script. A página Conexões avisa quando o script parou (mais de
-- uma hora sem rodar) ou quando a última rodada deu erro. Só a função abaixo
-- grava: a pessoa lê, mas não escreve estas colunas.
--
-- Para desfazer:
--   drop function if exists public.inbox_heartbeat(text, text, smallint);
--   alter table public.user_settings drop column if exists inbox_script_version,
--     drop column if exists inbox_last_error_at, drop column if exists inbox_last_error;
-- =============================================================================
alter table public.user_settings
  add column if not exists inbox_last_error text check (inbox_last_error is null or char_length(inbox_last_error) <= 500),
  add column if not exists inbox_last_error_at timestamptz,
  add column if not exists inbox_script_version smallint check (inbox_script_version between 1 and 1000);

comment on column public.user_settings.inbox_last_error is 'Erro da última rodada do script do Google (vazio quando deu certo).';
comment on column public.user_settings.inbox_script_version is 'Versão do script colado no Google, para avisar quando há uma nova.';

create or replace function public.inbox_heartbeat(p_token text, p_error text, p_version smallint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if p_token is null or char_length(p_token) < 20 then
    raise exception 'Token inválido.' using errcode = '28000';
  end if;

  select s.user_id into v_user
  from public.user_settings s
  where s.inbox_token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');

  if v_user is null then
    raise exception 'Token inválido.' using errcode = '28000';
  end if;

  update public.user_settings
  set inbox_last_contact_at = now(),
      inbox_last_error = nullif(left(btrim(coalesce(p_error, '')), 500), ''),
      inbox_last_error_at = case when nullif(btrim(coalesce(p_error, '')), '') is null then inbox_last_error_at else now() end,
      inbox_script_version = case when p_version between 1 and 1000 then p_version else inbox_script_version end
  where user_id = v_user;
end;
$$;

-- Só a rota do script usa, com o token. Como a inbox_ingest: anon, nunca authenticated.
revoke all on function public.inbox_heartbeat(text, text, smallint) from public, authenticated;
grant execute on function public.inbox_heartbeat(text, text, smallint) to anon;
