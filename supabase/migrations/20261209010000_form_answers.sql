-- =============================================================================
-- Banco de respostas: perguntas que se repetem nos formulários de candidatura
-- (pretensão salarial, disponibilidade, "por que essa vaga") e a resposta de
-- cada pessoa. A resposta pode usar {empresa} e {cargo}, trocados pelo app na
-- hora de copiar.
--
-- Para desfazer (apaga as respostas guardadas):
--   drop table if exists public.form_answers;
-- =============================================================================
create table public.form_answers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  question text not null check (char_length(btrim(question)) between 1 and 200),
  answer text not null check (char_length(btrim(answer)) between 1 and 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.form_answers is 'Respostas prontas para formulários de candidatura, de cada pessoa.';

-- Uma resposta por pergunta (também serve de índice por pessoa).
create unique index form_answers_user_question_idx on public.form_answers (user_id, lower(btrim(question)));

revoke all on public.form_answers from anon, authenticated;
grant select, insert, update, delete on public.form_answers to authenticated;

alter table public.form_answers enable row level security;

create policy "Usuário lê as próprias respostas"
  on public.form_answers for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Usuário cria respostas para si"
  on public.form_answers for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Usuário atualiza as próprias respostas"
  on public.form_answers for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Usuário exclui as próprias respostas"
  on public.form_answers for delete to authenticated
  using ((select auth.uid()) = user_id);
