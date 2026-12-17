-- Gestão SOS · permissões (pedido da operação):
--   Atendente técnico (equipe), analista financeiro, supervisor e administrador (novo perfil "adm")
--   VEEM e EDITAM tudo: todos os chamados, linha do tempo, custos, cadastros, configurações e financeiro.
--   EXCLUIR (cadastros, custos) e definir acessos (usuários, perfis e senhas): só supervisor e administrador.
--   Confirmar/recusar pagamento (comprovante + NF): analista financeiro, supervisor e administrador.
--   Filial continua restrita aos chamados e veículos da própria filial.
-- Mesmas regras de sos-app/src/domain/permissoes.ts. Idempotente; aplicar depois de 101–107.

alter table public.sos_usuarios drop constraint if exists sos_usuarios_perfil_check;
alter table public.sos_usuarios add constraint sos_usuarios_perfil_check check (perfil in ('supervisor','adm','equipe','filial','financeiro'));

-- Gestor (supervisor ou administrador): exclui e define acessos. sos_supervisor() passa a valer para os dois.
create or replace function public.sos_supervisor() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.sos_perfil() in ('supervisor','adm'), false); $$;
-- Perfis gerais: veem e editam tudo.
create or replace function public.sos_geral() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.sos_perfil() in ('supervisor','adm','equipe','financeiro'), false); $$;
create or replace function public.sos_financeiro() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.sos_perfil() in ('supervisor','adm','financeiro'), false); $$;
revoke execute on function public.sos_geral() from public, anon;
grant execute on function public.sos_geral() to authenticated;

create or replace function public.sos_ve_chamado(p_atendente text, p_filial text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when public.sos_geral() then true
              when public.sos_perfil() = 'filial' then p_filial is not null and p_filial = public.sos_minha_filial()
              else false end;
$$;
create or replace function public.sos_atualiza_chamado_id(p_chamado text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.sos_geral() and exists (select 1 from public.sos_chamados c where c.id = p_chamado);
$$;

-- Cadastros (menos usuários): perfis gerais incluem e alteram; só o gestor exclui.
do $$ declare t text; begin
  foreach t in array array['sos_filiais','sos_motoristas','sos_marcas','sos_modelos','sos_tipos_veiculo',
    'sos_tipos_ocorrencia','sos_categorias_despesa','sos_responsaveis','sos_veiculos']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_gravar', t);
    execute format('drop policy if exists %I on public.%I', t || '_incluir', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select public.sos_geral()))', t || '_incluir', t);
    execute format('drop policy if exists %I on public.%I', t || '_editar', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select public.sos_geral())) with check ((select public.sos_geral()))', t || '_editar', t);
    execute format('drop policy if exists %I on public.%I', t || '_excluir', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select public.sos_supervisor()))', t || '_excluir', t);
  end loop;
end $$;
-- (sos_usuarios mantém sos_usuarios_gravar: só o gestor — usuários, perfis e acessos)

drop policy if exists sos_veiculos_ler on public.sos_veiculos;
create policy sos_veiculos_ler on public.sos_veiculos for select to authenticated
  using ((select public.sos_geral()) or filial_id = (select public.sos_minha_filial()));

drop policy if exists sos_config_gravar on public.sos_config;
create policy sos_config_gravar on public.sos_config for update to authenticated using ((select public.sos_geral())) with check ((select public.sos_geral()));

-- Chamados: qualquer perfil abre (filial só na própria); perfis gerais editam.
drop policy if exists sos_chamados_abrir on public.sos_chamados;
create policy sos_chamados_abrir on public.sos_chamados for insert to authenticated
  with check ((select public.sos_membro()) and ((select public.sos_perfil()) <> 'filial' or filial_id = (select public.sos_minha_filial())));
drop policy if exists sos_chamados_editar on public.sos_chamados;
create policy sos_chamados_editar on public.sos_chamados for update to authenticated
  using ((select public.sos_geral())) with check ((select public.sos_geral()));

drop policy if exists sos_atualizacoes_gravar on public.sos_atualizacoes;
create policy sos_atualizacoes_gravar on public.sos_atualizacoes for insert to authenticated with check (
  public.sos_ve_chamado_id(chamado_id) and (
    tipo in ('observacao','correcao')
    or (tipo in ('etapa','operacional','justificativa','atribuicao') and public.sos_atualiza_chamado_id(chamado_id))
  ));

drop policy if exists sos_reportes_ler on public.sos_reportes;
create policy sos_reportes_ler on public.sos_reportes for select to authenticated using (
  (select public.sos_geral()) or usuario_id = (select public.sos_eu_id())
  or exists (select 1 from public.sos_veiculos v where v.id = veiculo_id and v.filial_id = (select public.sos_minha_filial())));

drop policy if exists sos_custos_sup on public.sos_custos;
create policy sos_custos_sup on public.sos_custos for update to authenticated using ((select public.sos_geral())) with check ((select public.sos_geral()));
-- sos_custos_excluir continua só com o gestor (sos_supervisor).

drop policy if exists sos_posicoes_ler on public.sos_posicoes;
create policy sos_posicoes_ler on public.sos_posicoes for select to authenticated
  using ((chamado_id is null and (select public.sos_geral())) or public.sos_ve_chamado_id(chamado_id));

drop policy if exists sos_notificacoes_ler on public.sos_notificacoes;
create policy sos_notificacoes_ler on public.sos_notificacoes for select to authenticated using ((select public.sos_geral()));
drop policy if exists sos_auditoria_ler on public.sos_auditoria;
create policy sos_auditoria_ler on public.sos_auditoria for select to authenticated using ((select public.sos_geral()));

drop policy if exists sos_pagamentos_ler on public.sos_pagamentos;
create policy sos_pagamentos_ler on public.sos_pagamentos for select to authenticated using ((select public.sos_geral()));
