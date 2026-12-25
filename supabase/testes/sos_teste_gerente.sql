-- Testes do perfil Gerente, dos pedidos de exclusão e da exclusão de O.S. (112). Rodar depois de sos_teste_abertura.sql.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create function pg_temp.entrar(email text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('email', email)::text, false); $$;
create function pg_temp.falha(sql text, esperado text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm ilike '%' || esperado || '%' then return; end if;
    raise exception 'falhou com mensagem inesperada: % (sql: %)', sqlerrm, sql;
  end;
  raise exception 'deveria ter falhado: %', sql;
end $$;
grant execute on all functions in schema pg_temp to authenticated;
update sos_usuarios set ativo = true where id = 'carlos';
insert into sos_usuarios (id, nome, email, perfil, cor) values ('ger', 'Gerente', 'ger@t.com', 'gerente', '#000020');

-- O.S. com linha do tempo, anexo e reporte, para excluir depois
select pg_temp.entrar('carlos@t.com'); set role authenticated;
insert into sos_chamados (id, placa, filial_id, descricao, carga) values ('x1','EXC1A23','fi-recife','Duplicada','vazio');
insert into sos_atualizacoes (id, chamado_id, tipo, etapa, descricao) values ('x1-d', 'x1', 'etapa', 'deslocamento', 'saiu');
insert into sos_reportes (id, placa, usuario_id, descricao, chamado_id) values ('x1-r', 'EXC1A23', 'carlos', 'report', 'x1');
reset role;

-- Gerente vê tudo, não grava nada
select pg_temp.entrar('ger@t.com'); set role authenticated;
do $$ begin
  assert (select count(*) from sos_chamados) >= 3, 'gerente vê os chamados';
  assert (select count(*) from sos_atualizacoes where chamado_id = 'x1') = 2, 'gerente vê a linha do tempo';
end $$;
select pg_temp.falha($$insert into sos_chamados (id, placa, filial_id, descricao, carga) values ('g1','GER1A23','fi-recife','x','vazio')$$, 'row-level security');
select pg_temp.falha($$insert into sos_atualizacoes (chamado_id, tipo, descricao) values ('x1','observacao','oi')$$, 'row-level security');
select pg_temp.falha($$insert into sos_reportes (placa, usuario_id, descricao) values ('EXC1A23','ger','x')$$, 'row-level security');
select pg_temp.falha($$insert into sos_solicitacoes (alvo_tipo, alvo_id, motivo) values ('chamado','x1','x')$$, 'row-level security');
select pg_temp.falha($$select public.sos_excluir_chamado('x1','x')$$, 'Só o supervisor');
reset role;

-- Atendente pede; o nome vem do cadastro; não pode decidir nem excluir
select pg_temp.entrar('carlos@t.com'); set role authenticated;
insert into sos_solicitacoes (id, alvo_tipo, alvo_id, alvo_nome, motivo, solicitado_nome, status) values ('s1','chamado','x1','O.S. x1','Aberta em duplicidade','Outro Nome','aprovada');
select pg_temp.falha($$insert into sos_solicitacoes (alvo_tipo, alvo_id, motivo) values ('chamado','x1','de novo')$$, 'duplicate');
select pg_temp.falha($$insert into sos_solicitacoes (alvo_tipo, alvo_id, motivo) values ('chamado','x1','  ')$$, 'check');
do $$ begin
  assert (select solicitado_nome from sos_solicitacoes where id = 's1') = 'Carlos', 'nome de quem pediu vem do cadastro';
  assert (select status from sos_solicitacoes where id = 's1') = 'pendente', 'sempre nasce pendente';
end $$;
update sos_solicitacoes set status = 'aprovada' where id = 's1';
do $$ begin assert (select status from sos_solicitacoes where id = 's1') = 'pendente', 'atendente não decide'; end $$;
select pg_temp.falha($$select public.sos_excluir_chamado('x1','x')$$, 'Só o supervisor');
select pg_temp.falha($$delete from sos_atualizacoes where chamado_id = 'x1'$$, 'permission denied');
reset role;

-- Supervisor: recusar exige motivo; excluir apaga a O.S. e guarda a cópia na auditoria
select pg_temp.entrar('sup@t.com'); set role authenticated;
select pg_temp.falha($$update sos_solicitacoes set status = 'recusada' where id = 's1'$$, 'por que');
select pg_temp.falha($$select public.sos_excluir_chamado('x1','  ')$$, 'motivo');
select public.sos_excluir_chamado('x1', 'Pedido do Carlos: duplicada');
update sos_solicitacoes set status = 'aprovada', resposta = 'ok' where id = 's1';
select pg_temp.falha($$update sos_solicitacoes set status = 'recusada', resposta = 'x' where id = 's1'$$, 'já foi decidido');
reset role;
do $$ begin
  assert not exists (select 1 from sos_chamados where id = 'x1'), 'O.S. excluída';
  assert not exists (select 1 from sos_atualizacoes where chamado_id = 'x1'), 'linha do tempo excluída';
  assert (select chamado_id from sos_reportes where id = 'x1-r') is null, 'reporte fica, sem o vínculo';
  assert (select antes->>'motivo_exclusao' from sos_auditoria where entidade = 'sos_chamados' and entidade_id = 'x1' and antes ? 'motivo_exclusao') = 'Pedido do Carlos: duplicada', 'auditoria com motivo';
  assert jsonb_array_length((select antes->'linha_do_tempo' from sos_auditoria where entidade_id = 'x1' and antes ? 'linha_do_tempo')) = 2, 'cópia da linha do tempo';
  assert (select decidido_nome from sos_solicitacoes where id = 's1') = 'Sup', 'quem decidiu';
end $$;
-- fora da exclusão, a linha do tempo continua imutável
select pg_temp.falha($$delete from sos_atualizacoes where chamado_id = 'c1'$$, 'não podem ser alterados');
select 'TESTES DO GERENTE E DA EXCLUSÃO PASSARAM';
