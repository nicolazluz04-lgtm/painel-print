-- Gestão SOS · 106: Nova Ordem de Serviço no formato do painel antigo.
-- Marca do veículo (Sascar) e Matriz de Defeitos (origem da O.S., grupo, sistema, item, falha, complemento e código).
-- Idempotente: pode rodar mais de uma vez.

alter table public.sos_chamados
  add column if not exists marca text not null default '',
  add column if not exists origem_os text not null default '',
  add column if not exists grupo_defeito text not null default '',
  add column if not exists sistema_defeito text not null default '',
  add column if not exists item_defeito text not null default '',
  add column if not exists falha_defeito text not null default '',
  add column if not exists complemento_defeito text not null default '',
  add column if not exists cod_defeito text not null default '';

alter table public.sos_chamados drop constraint if exists sos_chamados_grupo_defeito_valido;
alter table public.sos_chamados add constraint sos_chamados_grupo_defeito_valido
  check (grupo_defeito in ('', 'MEC', 'ELE', 'FUN', 'BAU', 'BOR'));
alter table public.sos_chamados drop constraint if exists sos_chamados_defeito_tamanho;
alter table public.sos_chamados add constraint sos_chamados_defeito_tamanho
  check (length(marca) <= 80 and length(origem_os) <= 10 and length(sistema_defeito) <= 120 and length(item_defeito) <= 160
         and length(falha_defeito) <= 160 and length(complemento_defeito) <= 200 and length(cod_defeito) <= 20);
-- falha só com grupo e item
alter table public.sos_chamados drop constraint if exists sos_chamados_defeito_completo;
alter table public.sos_chamados add constraint sos_chamados_defeito_completo
  check (falha_defeito = '' or (grupo_defeito <> '' and item_defeito <> ''));

create index if not exists sos_chamados_grupo_defeito_idx on public.sos_chamados (grupo_defeito) where grupo_defeito <> '';
