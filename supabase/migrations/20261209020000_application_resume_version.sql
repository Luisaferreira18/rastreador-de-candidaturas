-- =============================================================================
-- Qual currículo foi enviado em cada candidatura: o nome do arquivo e a data da
-- versão ("cv-dados.pdf (versão de 05/12/2026)") ou o que a pessoa escrever. É
-- só o registro: o PDF de versões antigas não é guardado. O RLS não muda.
--
-- Para desfazer (apaga só esse registro):
--   alter table public.applications drop column if exists resume_version;
-- =============================================================================
alter table public.applications
  add column if not exists resume_version text
  check (resume_version is null or char_length(btrim(resume_version)) between 1 and 200);

comment on column public.applications.resume_version is 'Versão do currículo enviada nesta candidatura (texto).';
