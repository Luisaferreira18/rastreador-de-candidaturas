-- =============================================================================
-- Quando o script do Google falou com o app pela última vez. A tela de conexão
-- usa para dizer "Conectado" assim que o script roda, mesmo sem e-mail novo.
-- Só a função abaixo grava: a pessoa lê, mas não escreve esta coluna.
-- =============================================================================
alter table public.user_settings add column if not exists inbox_last_contact_at timestamptz;

create or replace function public.inbox_touch(p_token text)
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

  update public.user_settings set inbox_last_contact_at = now() where user_id = v_user;
end;
$$;

-- Só a rota do script usa, com o token. Como a inbox_ingest: anon, nunca authenticated.
revoke all on function public.inbox_touch(text) from public, authenticated;
grant execute on function public.inbox_touch(text) to anon;

-- =============================================================================
-- Logo da empresa, quando a fonte informa (a Gupy manda o da página de
-- carreiras). Vai da vaga sugerida para a candidatura. Só endereço https.
-- =============================================================================
alter table public.job_leads add column if not exists logo_url text
  check (logo_url is null or (logo_url ~ '^https://' and char_length(logo_url) <= 500));
alter table public.applications add column if not exists logo_url text
  check (logo_url is null or (logo_url ~ '^https://' and char_length(logo_url) <= 500));
