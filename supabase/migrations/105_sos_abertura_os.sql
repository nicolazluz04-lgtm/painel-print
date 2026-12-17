-- ════════════════════════════════════════════════════════════════════════════
-- Gestão SOS · 105 — abertura de O.S.: 14 filiais fixas, carregado/vazio, modelo e cache da Sascar
-- Pode rodar mais de uma vez.
-- ════════════════════════════════════════════════════════════════════════════

-- As 14 filiais da Print (fixas na janela de abertura). Ids estáveis; nomes e coordenadas ajustáveis em Cadastros.
insert into public.sos_filiais (id, nome, cidade, uf, lat, lng) values
  ('fi-belem', 'Belém', 'Belém', 'PA', -1.3724, -48.3836),
  ('fi-brasilia', 'Brasília', 'Brasília', 'DF', -15.8792, -48.0544),
  ('fi-campo-grande', 'Campo Grande', 'Campo Grande', 'MS', -20.4921, -54.6174),
  ('fi-curitiba', 'Curitiba', 'Curitiba', 'PR', -25.4331, -49.1625),
  ('fi-distrito-federal', 'Distrito Federal', 'Brasília', 'DF', -15.7939, -47.8828),
  ('fi-feira-de-santana', 'Feira de Santana', 'Feira de Santana', 'BA', -12.2321, -38.9579),
  ('fi-manaus', 'Manaus', 'Manaus', 'AM', -3.119, -60.0217),
  ('fi-porto-velho', 'Porto Velho', 'Porto Velho', 'RO', -8.7991, -63.8026),
  ('fi-recife', 'Recife', 'Recife', 'PE', -8.08, -34.9434),
  ('fi-salvador', 'Salvador', 'Salvador', 'BA', -12.9714, -38.5014),
  ('fi-sao-paulo', 'São Paulo', 'São Paulo', 'SP', -23.5505, -46.6333),
  ('fi-serra-es', 'Serra ES', 'Serra', 'ES', -20.1201, -40.3016),
  ('fi-uberaba', 'Uberaba', 'Uberaba', 'MG', -19.7472, -47.9381),
  ('fi-vitoria-da-conquista', 'Vitória da Conquista', 'Vitória da Conquista', 'BA', -14.8983, -40.8438)
on conflict (id) do nothing;

-- Chamado: modelo do veículo (vem da Sascar ou é digitado) e situação da carga na abertura.
alter table public.sos_chamados add column if not exists modelo text not null default '';
alter table public.sos_chamados add column if not exists carga text;
do $$ begin
  alter table public.sos_chamados add constraint sos_chamados_carga_valida check (carga is null or carga in ('carregado', 'vazio'));
exception when duplicate_object then null; end $$;

-- Chamado novo precisa dizer se está carregado ou vazio (os antigos ficam sem a informação).
create or replace function public.sos_chamado_exige_carga() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.carga is null then raise exception 'Informe se o veículo está carregado ou vazio.'; end if;
  new.modelo := left(trim(coalesce(new.modelo, '')), 120);
  return new;
end $$;
drop trigger if exists sos_chamado_carga on public.sos_chamados;
create trigger sos_chamado_carga before insert on public.sos_chamados for each row execute function public.sos_chamado_exige_carga();

-- Cache da frota da Sascar (lista de veículos com modelo), gravado só pela Edge Function sos-sascar-veiculo.
create table if not exists public.sos_sascar_frota (
  placa text primary key,
  id_veiculo bigint,
  modelo text not null default '',
  marca text not null default '',
  dados jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);
alter table public.sos_sascar_frota enable row level security;   -- sem políticas: só o service_role (Edge Function) lê e grava
revoke all on public.sos_sascar_frota from anon, authenticated;
