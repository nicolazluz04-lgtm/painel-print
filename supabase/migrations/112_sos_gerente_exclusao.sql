-- Gestão SOS · perfil Gerente (só visualização), pedidos de exclusão e exclusão de O.S. pelo supervisor/administrador.
-- Mesmas regras de sos-app/src/domain/permissoes.ts. Idempotente; aplicar depois de 101–111.

-- ── Perfil Gerente ────────────────────────────────────────────────────────────
alter table public.sos_usuarios drop constraint if exists sos_usuarios_perfil_check;
alter table public.sos_usuarios add constraint sos_usuarios_perfil_check check (perfil in ('supervisor','adm','equipe','filial','financeiro','gerente'));

-- Quem pode gravar alguma coisa: qualquer membro menos o gerente (que só acompanha).
create or replace function public.sos_escreve() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.sos_perfil() is not null and public.sos_perfil() <> 'gerente', false); $$;
revoke execute on function public.sos_escreve() from public, anon;
grant execute on function public.sos_escreve() to authenticated;

-- O gerente vê todos os chamados (e, por eles, linha do tempo, anexos, custos e posições).
create or replace function public.sos_ve_chamado(p_atendente text, p_filial text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when public.sos_geral() or public.sos_perfil() = 'gerente' then true
              when public.sos_perfil() = 'filial' then p_filial is not null and p_filial = public.sos_minha_filial()
              else false end;
$$;

drop policy if exists sos_veiculos_ler on public.sos_veiculos;
create policy sos_veiculos_ler on public.sos_veiculos for select to authenticated
  using ((select public.sos_geral()) or (select public.sos_perfil()) = 'gerente' or filial_id = (select public.sos_minha_filial()));
drop policy if exists sos_posicoes_ler on public.sos_posicoes;
create policy sos_posicoes_ler on public.sos_posicoes for select to authenticated
  using ((chamado_id is null and ((select public.sos_geral()) or (select public.sos_perfil()) = 'gerente')) or public.sos_ve_chamado_id(chamado_id));
drop policy if exists sos_reportes_ler on public.sos_reportes;
create policy sos_reportes_ler on public.sos_reportes for select to authenticated using (
  (select public.sos_geral()) or (select public.sos_perfil()) = 'gerente' or usuario_id = (select public.sos_eu_id())
  or exists (select 1 from public.sos_veiculos v where v.id = veiculo_id and v.filial_id = (select public.sos_minha_filial())));

-- Gravações que antes bastava ser membro: o gerente fica de fora.
drop policy if exists sos_chamados_abrir on public.sos_chamados;
create policy sos_chamados_abrir on public.sos_chamados for insert to authenticated
  with check ((select public.sos_escreve()) and ((select public.sos_perfil()) <> 'filial' or filial_id = (select public.sos_minha_filial())));
drop policy if exists sos_atualizacoes_gravar on public.sos_atualizacoes;
create policy sos_atualizacoes_gravar on public.sos_atualizacoes for insert to authenticated with check (
  (select public.sos_escreve()) and public.sos_ve_chamado_id(chamado_id) and (
    tipo in ('observacao','correcao')
    or (tipo in ('etapa','operacional','justificativa','atribuicao') and public.sos_atualiza_chamado_id(chamado_id))
  ));
drop policy if exists sos_reportes_gravar on public.sos_reportes;
create policy sos_reportes_gravar on public.sos_reportes for insert to authenticated
  with check ((select public.sos_escreve()) and usuario_id = (select public.sos_eu_id()));
drop policy if exists sos_anexos_gravar on public.sos_anexos;
create policy sos_anexos_gravar on public.sos_anexos for insert to authenticated with check (
  (select public.sos_escreve()) and (chamado_id is null or public.sos_ve_chamado_id(chamado_id)));
do $$ begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists sos_anexos_enviar on storage.objects;
    create policy sos_anexos_enviar on storage.objects for insert to authenticated
      with check (bucket_id = 'sos-anexos' and (select public.sos_escreve()));
  end if;
end $$;

-- ── Pedidos de exclusão ──────────────────────────────────────────────────────
create table if not exists public.sos_solicitacoes (
  id text primary key default gen_random_uuid()::text,
  alvo_tipo text not null check (alvo_tipo in ('chamado','filiais','motoristas','marcas','modelos','tipos_veiculo','veiculos','tipos_ocorrencia','categorias_despesa','responsaveis')),
  alvo_id text not null, alvo_nome text not null default '',
  motivo text not null check (btrim(motivo) <> ''),
  solicitado_por text references public.sos_usuarios(id), solicitado_nome text not null default '',
  criado_em timestamptz not null default now(),
  status text not null default 'pendente' check (status in ('pendente','aprovada','recusada')),
  decidido_por text references public.sos_usuarios(id), decidido_nome text not null default '', decidido_em timestamptz,
  resposta text not null default ''
);
create index if not exists sos_solicitacoes_status on public.sos_solicitacoes (status, criado_em desc);
create unique index if not exists sos_solicitacoes_uma_pendente on public.sos_solicitacoes (alvo_tipo, alvo_id) where status = 'pendente';
alter table public.sos_solicitacoes enable row level security;
revoke all on public.sos_solicitacoes from anon;
grant select, insert, update on public.sos_solicitacoes to authenticated;

-- Quem pede é sempre quem está logado (o nome vem do cadastro, não da tela); quem decide também.
create or replace function public.sos_solicitacao_antes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare eu public.sos_usuarios := public.sos_eu();
begin
  if tg_op = 'INSERT' then
    new.solicitado_por := eu.id; new.solicitado_nome := coalesce(eu.nome, ''); new.criado_em := now();
    new.status := 'pendente'; new.decidido_por := null; new.decidido_nome := ''; new.decidido_em := null; new.resposta := '';
  else
    if old.status <> 'pendente' then raise exception 'Este pedido já foi decidido.'; end if;
    if new.status not in ('aprovada','recusada') then raise exception 'Decida: aprovar ou recusar.'; end if;
    if new.status = 'recusada' and btrim(new.resposta) = '' then raise exception 'Diga por que o pedido foi recusado.'; end if;
    new.alvo_tipo := old.alvo_tipo; new.alvo_id := old.alvo_id; new.alvo_nome := old.alvo_nome; new.motivo := old.motivo;
    new.solicitado_por := old.solicitado_por; new.solicitado_nome := old.solicitado_nome; new.criado_em := old.criado_em;
    new.decidido_por := eu.id; new.decidido_nome := coalesce(eu.nome, ''); new.decidido_em := now();
  end if;
  return new;
end $$;
drop trigger if exists sos_solicitacao_antes on public.sos_solicitacoes;
create trigger sos_solicitacao_antes before insert or update on public.sos_solicitacoes for each row execute function public.sos_solicitacao_antes();
drop trigger if exists sos_solicitacoes_aud on public.sos_solicitacoes;
create trigger sos_solicitacoes_aud after insert or update or delete on public.sos_solicitacoes for each row execute function public.sos_auditar();

drop policy if exists sos_solicitacoes_ler on public.sos_solicitacoes;
create policy sos_solicitacoes_ler on public.sos_solicitacoes for select to authenticated
  using ((select public.sos_supervisor()) or solicitado_por = (select public.sos_eu_id()));
drop policy if exists sos_solicitacoes_pedir on public.sos_solicitacoes;
create policy sos_solicitacoes_pedir on public.sos_solicitacoes for insert to authenticated
  with check ((select public.sos_geral()) and not (select public.sos_supervisor()));
drop policy if exists sos_solicitacoes_decidir on public.sos_solicitacoes;
create policy sos_solicitacoes_decidir on public.sos_solicitacoes for update to authenticated
  using ((select public.sos_supervisor())) with check ((select public.sos_supervisor()));
-- (sem DELETE: o pedido fica como histórico)

-- ── Exclusão de O.S. (só supervisor/administrador) ───────────────────────────
-- A linha do tempo e os reportes são imutáveis; a exclusão da O.S. libera só os registros DESTA O.S., dentro desta função.
create or replace function public.sos_bloquear_alteracao() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'sos_atualizacoes' and tg_op = 'DELETE' and old.chamado_id = current_setting('sos.excluindo_chamado', true) then return old; end if;
  if tg_table_name = 'sos_reportes' and tg_op = 'UPDATE' and old.chamado_id = current_setting('sos.excluindo_chamado', true)
     and new.chamado_id is null and (to_jsonb(new) - 'chamado_id') = (to_jsonb(old) - 'chamado_id') then return new; end if;
  raise exception 'Registros históricos não podem ser alterados nem apagados. Registre uma correção.';
end $$;

create or replace function public.sos_excluir_chamado(p_id text, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.sos_chamados;
begin
  if not public.sos_supervisor() then raise exception 'Só o supervisor e o administrador excluem O.S.'; end if;
  if btrim(coalesce(p_motivo, '')) = '' then raise exception 'Informe o motivo da exclusão.'; end if;
  select * into c from public.sos_chamados where id = p_id;
  if not found then raise exception 'O.S. não encontrada.'; end if;
  insert into public.sos_auditoria (usuario_nome, acao, entidade, entidade_id, antes, depois)
  values (coalesce((public.sos_eu()).nome, 'sistema'), 'excluir', 'sos_chamados', p_id,
          to_jsonb(c) || jsonb_build_object('motivo_exclusao', btrim(p_motivo),
            'linha_do_tempo', (select coalesce(jsonb_agg(to_jsonb(a) order by a.criado_em), '[]'::jsonb) from public.sos_atualizacoes a where a.chamado_id = p_id)), null);
  perform set_config('sos.excluindo_chamado', p_id, true);
  delete from public.sos_anexos where chamado_id = p_id or atualizacao_id in (select id from public.sos_atualizacoes where chamado_id = p_id);
  delete from public.sos_custos where chamado_id = p_id;
  delete from public.sos_posicoes where chamado_id = p_id;
  delete from public.sos_notificacoes where chamado_id = p_id;
  if to_regclass('public.sos_pagamentos') is not null then execute 'delete from public.sos_pagamentos where chamado_id = $1' using p_id; end if;
  update public.sos_reportes set chamado_id = null where chamado_id = p_id;
  delete from public.sos_atualizacoes where chamado_id = p_id;
  delete from public.sos_chamados where id = p_id;
  perform set_config('sos.excluindo_chamado', '', true);
end $$;
revoke execute on function public.sos_excluir_chamado(text, text) from public, anon;
grant execute on function public.sos_excluir_chamado(text, text) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.sos_solicitacoes; exception when duplicate_object then null; end;
  end if;
end $$;
