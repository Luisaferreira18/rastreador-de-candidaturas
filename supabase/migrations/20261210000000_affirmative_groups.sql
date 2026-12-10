-- =============================================================================
-- Vagas afirmativas: de quais grupos a pessoa faz parte. Null quer dizer que ela
-- não informou (a vaga afirmativa fica, com um aviso); uma lista, mesmo vazia,
-- tira da busca as vagas só para grupos fora dela.
-- =============================================================================
alter table public.job_profiles
  add column affirmative_groups text[] check (
    affirmative_groups is null
    or affirmative_groups <@ array['pcd', 'negras', 'mulheres', 'indigenas', 'lgbtqia', '50mais']::text[]
  );

-- Os alertas do LinkedIn usam a mesma regra.
create or replace function public.job_alert_context(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_profile jsonb;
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

  select jsonb_build_object(
    'roles', p.roles,
    'keywords', p.keywords,
    'excluded_words', p.excluded_words,
    'city', p.city,
    'state', p.state,
    'work_models', p.work_models,
    'job_types', p.job_types,
    'min_salary_cents', p.min_salary_cents,
    'auto_search', p.auto_search,
    'affirmative_groups', p.affirmative_groups
  ) into v_profile
  from public.job_profiles p
  where p.user_id = v_user;

  -- Sem perfil de busca, não há com o que comparar.
  if v_profile is null then
    return null;
  end if;

  return jsonb_build_object(
    'profile', v_profile,
    'resume', (
      select jsonb_build_object(
        'skills', r.skills,
        'languages', r.languages,
        'course', r.course,
        'education_status', r.education_status,
        'graduation_year', r.graduation_year,
        'experience_months', r.experience_months
      )
      from public.resumes r
      where r.user_id = v_user
    ),
    'applications', coalesce((
      select jsonb_agg(jsonb_build_object('company', a.company, 'role_title', a.role_title, 'job_url', a.job_url))
      from public.applications a
      where a.user_id = v_user
    ), '[]'::jsonb),
    'leads', coalesce((
      select jsonb_agg(jsonb_build_object(
        'source', l.source, 'external_id', l.external_id, 'company', l.company, 'title', l.title, 'url', l.url
      ))
      from (
        select * from public.job_leads
        where user_id = v_user
        order by found_at desc
        limit 5000
      ) l
    ), '[]'::jsonb)
  );
end;
$$;
