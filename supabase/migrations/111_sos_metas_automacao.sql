-- Metas dos indicadores do Dashboard e distribuição automática de chamados sem responsável.
alter table public.sos_config add column if not exists metas jsonb not null default '{}'::jsonb;
alter table public.sos_config add column if not exists distribuicao_automatica boolean not null default false;
alter table public.sos_config drop constraint if exists sos_config_metas;
alter table public.sos_config add constraint sos_config_metas check (jsonb_typeof(metas) = 'object');
