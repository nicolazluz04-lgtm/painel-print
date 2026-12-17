-- Testes das regras do banco da Gestão SOS (rodar depois de stub_supabase.sql e 101_sos_schema.sql).
-- Cada bloco entra como um usuário (claims do JWT) e confere o que o RLS e os gatilhos permitem.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
insert into sos_filiais (id, nome) values ('f1','Filial 1'), ('f2','Filial 2');
insert into sos_usuarios (id, nome, email, perfil, cor, atendente, filial_id) values
 ('sup','Sup','sup@t.com','supervisor','#000001',false,null),
 ('carlos','Carlos','carlos@t.com','equipe','#2563eb',true,null),
 ('marcos','Marcos','marcos@t.com','equipe','#16a34a',true,null),
 ('fil1','Filial1','fil1@t.com','filial','#000003',false,'f1');
insert into sos_veiculos (id, placa, filial_id) values ('v1','ABC1D23','f1'), ('v2','XYZ9876','f2');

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

-- 1) Filial abre chamado da própria filial; número automático; linha do tempo com "aberto"
select pg_temp.entrar('fil1@t.com'); set role authenticated;
insert into sos_chamados (id, placa, filial_id, descricao, atendente_id, etapa, carga) values ('c1','abc-1d23','f1','Não dá partida','carlos','execucao','carregado');
select pg_temp.falha($$insert into sos_chamados (id, placa, filial_id, descricao, carga) values ('cx','XYZ9876','f2','x','vazio')$$, 'row-level security');
reset role;
do $$ declare c sos_chamados; begin
  select * into c from sos_chamados where id='c1';
  assert c.numero = 1001, 'numero automatico';
  assert c.placa = 'ABC1D23', 'placa normalizada';
  assert c.etapa = 'aberto' and c.atendente_id is null, 'etapa/atendente forçados';
  assert c.aberto_por = 'fil1', 'aberto_por';
  assert (select count(*) from sos_atualizacoes where chamado_id='c1' and etapa='aberto' and valida) = 1, 'registro de abertura';
  assert (select count(*) from sos_notificacoes where chamado_id='c1' and evento='novo_chamado' and status='nao_configurado') = 1, 'notificação não enviada';
  assert (select count(*) from sos_auditoria where entidade='sos_chamados' and entidade_id='c1') >= 1, 'auditoria';
end $$;

-- 2) Filial não registra andamento; observação sim, e não zera o relógio
update sos_chamados set ultima_valida_em = ultima_valida_em where id='c1'; -- sem efeito
select pg_temp.entrar('fil1@t.com'); set role authenticated;
select pg_temp.falha($$insert into sos_atualizacoes (chamado_id, tipo, etapa, descricao) values ('c1','etapa','deslocamento','x')$$, 'Só o supervisor');
insert into sos_atualizacoes (chamado_id, tipo, descricao, valida) values ('c1','observacao','Cliente ligou cobrando', true);
reset role;
do $$ begin
  assert (select valida from sos_atualizacoes where chamado_id='c1' and tipo='observacao') = false, 'observacao nunca valida';
  assert (select usuario_nome from sos_atualizacoes where chamado_id='c1' and tipo='observacao') = 'Filial1', 'autor forçado';
end $$;

-- 3) Equipe (atendente técnico): assume, registra etapas; outro atendente continua vendo e também pode atualizar (108)
select pg_temp.entrar('marcos@t.com'); set role authenticated;
do $$ begin assert (select count(*) from sos_chamados where id='c1') = 1, 'marcos vê sem responsável'; end $$;
reset role;
select pg_temp.entrar('carlos@t.com'); set role authenticated;
insert into sos_atualizacoes (chamado_id, tipo, atendente_id, descricao) values ('c1','atribuicao','carlos','');
reset role;
do $$ declare c sos_chamados; begin
  select * into c from sos_chamados where id='c1';
  assert c.atendente_id = 'carlos' and c.etapa = 'responsavel_atribuido', 'assumiu';
  assert (select count(*) from sos_notificacoes where chamado_id='c1' and evento='responsavel_atribuido') = 1, 'notif atribuicao';
end $$;
select pg_temp.entrar('marcos@t.com'); set role authenticated;
do $$ begin assert (select count(*) from sos_chamados where id='c1') = 1, 'marcos continua vendo o chamado do carlos'; end $$;
reset role;
select pg_temp.entrar('fil1@t.com'); set role authenticated;
select pg_temp.falha($$insert into sos_atualizacoes (chamado_id, tipo, atendente_id, descricao) values ('c1','atribuicao','fil1','')$$, 'row-level security');
reset role;
select pg_temp.entrar('carlos@t.com'); set role authenticated;
insert into sos_atualizacoes (chamado_id, tipo, etapa, descricao) values ('c1','etapa','deslocamento','Saindo da base');
select pg_temp.falha($$insert into sos_atualizacoes (chamado_id, tipo, etapa, descricao) values ('c1','etapa','deslocamento','de novo')$$, 'já está nesta etapa');
select pg_temp.falha($$insert into sos_atualizacoes (chamado_id, tipo, etapa, descricao) values ('c1','etapa','aberto','voltar')$$, 'voltar');
select pg_temp.falha($$insert into sos_atualizacoes (chamado_id, tipo, descricao) values ('c1','operacional','   ')$$, 'Descreva');
-- justificativa limitada ao máximo configurado (240 min)
insert into sos_atualizacoes (chamado_id, tipo, descricao, espera_ate) values ('c1','justificativa','Aguardando peça', now() + interval '10 hours');
-- histórico imutável
select pg_temp.falha($$update sos_atualizacoes set descricao='x' where chamado_id='c1'$$, 'permission denied');
select pg_temp.falha($$delete from sos_atualizacoes where chamado_id='c1'$$, 'permission denied');
-- equipe edita os dados do chamado, mas etapa e horários só mudam pela linha do tempo
select pg_temp.falha($$update sos_chamados set etapa='liberado' where id='c1'$$, 'linha do tempo');
update sos_chamados set prioridade='alta' where id='c1';
-- e não apaga chamado
select pg_temp.falha($$delete from sos_chamados where id='c1'$$, 'permission denied');
reset role;
do $$ declare c sos_chamados; begin
  select * into c from sos_chamados where id='c1';
  assert c.etapa = 'deslocamento' and c.prioridade = 'alta', 'etapa/prioridade';
  assert c.espera_ate <= now() + interval '241 minutes' and c.espera_ate > now() + interval '239 minutes', 'prazo limitado';
  assert c.espera_motivo = 'Aguardando peça', 'motivo';
  assert (select count(*) from sos_atualizacoes where chamado_id='c1') = 5, 'registros mantidos';
end $$;
-- supervisor também não altera nem apaga histórico; supervisor também não apaga chamado
select pg_temp.entrar('sup@t.com'); set role authenticated;
select pg_temp.falha($$update sos_chamados set etapa='liberado' where id='c1'$$, 'linha do tempo');
update sos_chamados set prioridade='urgente' where id='c1';
select pg_temp.falha($$delete from sos_chamados where id='c1'$$, 'permission denied');
reset role;
do $$ begin assert (select count(*) from sos_chamados where id='c1') = 1, 'chamado não apagado'; end $$;

-- 4) Verificação de alertas: com espera justificada não alerta; sem, alerta uma vez por episódio
do $$ begin assert public.sos_verificar_alertas() = 0, 'espera justificada suspende'; end $$;
alter table sos_chamados disable trigger sos_chamado_bu;
update sos_chamados set espera_ate = now() - interval '3 hours', ultima_valida_em = now() - interval '5 hours' where id='c1';
alter table sos_chamados enable trigger sos_chamado_bu;
do $$ begin
  assert public.sos_verificar_alertas() = 1, 'critico gerado';
  assert public.sos_verificar_alertas() = 0, 'não repete';
  assert (select count(*) from sos_notificacoes where chamado_id='c1' and evento='chamado_critico') = 1, 'uma notificação';
end $$;

-- 5) Encerrado só aceita observação/correção
select pg_temp.entrar('carlos@t.com'); set role authenticated;
insert into sos_atualizacoes (chamado_id, tipo, etapa, descricao) values ('c1','etapa','liberado','Liberado');
insert into sos_atualizacoes (chamado_id, tipo, etapa, descricao) values ('c1','etapa','encerrado','Fim');
select pg_temp.falha($$insert into sos_atualizacoes (chamado_id, tipo, descricao) values ('c1','operacional','x')$$, 'encerrado');
insert into sos_atualizacoes (chamado_id, tipo, descricao, corrige_id) select 'c1','correcao','Horário de chegada correto: 14h', id from sos_atualizacoes where chamado_id='c1' and etapa='deslocamento';
reset role;
do $$ declare c sos_chamados; begin
  select * into c from sos_chamados where id='c1';
  assert c.etapa='encerrado' and c.liberado_em is not null and c.encerrado_em is not null, 'encerrado';
  assert c.espera_ate is null, 'espera limpa por atualização válida';
  assert (select count(*) from sos_notificacoes where chamado_id='c1' and evento='veiculo_liberado') = 1, 'notif liberado';
end $$;

-- 6) Cadastros: perfis gerais incluem e alteram; só supervisor/adm excluem e definem usuários; filial só vê os seus veículos
insert into sos_usuarios (id, nome, email, perfil, cor, atendente) values ('adm','Adm','adm@t.com','adm','#000005',false), ('joao','João','joao@t.com','financeiro','#000006',false);
select pg_temp.entrar('carlos@t.com'); set role authenticated;
insert into sos_filiais (id, nome) values ('fx','X');
update sos_filiais set cidade = 'Serra' where id = 'fx';
delete from sos_filiais where id = 'fx';   -- RLS: nenhuma linha afetada
select pg_temp.falha($$insert into sos_usuarios (nome, email, perfil) values ('Z','z@t.com','adm')$$, 'row-level security');
update sos_usuarios set perfil = 'adm' where id = 'carlos';   -- RLS: nenhuma linha afetada
update sos_config set limite_atencao = 25;
do $$ begin assert (select count(*) from sos_veiculos) = 2, 'equipe vê frota'; assert (select count(*) from sos_auditoria) > 0, 'equipe vê auditoria'; end $$;
reset role;
do $$ begin
  assert (select cidade from sos_filiais where id='fx') = 'Serra', 'equipe inclui e altera cadastro';
  assert (select perfil from sos_usuarios where id='carlos') = 'equipe', 'equipe não muda perfil';
  assert (select limite_atencao from sos_config) = 25, 'equipe altera configuração';
end $$;
update sos_config set limite_atencao = 30;
select pg_temp.entrar('joao@t.com'); set role authenticated;
delete from sos_filiais where id = 'fx';   -- financeiro também não exclui
do $$ begin assert (select count(*) from sos_chamados) = 1, 'financeiro vê chamados'; end $$;
reset role;
do $$ begin assert (select count(*) from sos_filiais where id='fx') = 1, 'só gestor exclui'; end $$;
select pg_temp.entrar('adm@t.com'); set role authenticated;
delete from sos_filiais where id = 'fx';
insert into sos_usuarios (id, nome, email, perfil, cor) values ('novo','Novo','novo@t.com','equipe','#000007');
reset role;
do $$ begin
  assert (select count(*) from sos_filiais where id='fx') = 0, 'adm exclui';
  assert (select count(*) from sos_usuarios where id='novo') = 1, 'adm cria usuário';
end $$;
select pg_temp.entrar('fil1@t.com'); set role authenticated;
do $$ begin assert (select count(*) from sos_veiculos) = 1, 'filial vê só os seus'; end $$;
update sos_config set limite_atencao = 1;  -- RLS: nenhuma linha afetada
reset role;
do $$ begin assert (select limite_atencao from sos_config) = 30, 'filial não altera config'; end $$;
select pg_temp.entrar('sup@t.com'); set role authenticated;
select pg_temp.falha($$update sos_config set limite_atencao = 90$$, 'sos_config_limites');
update sos_config set limite_atencao = 20;
insert into sos_tipos_ocorrencia (nome) values ('Pane seca');
reset role;
select pg_temp.entrar('ninguem@t.com'); set role authenticated;
do $$ begin assert (select count(*) from sos_chamados) + (select count(*) from sos_filiais) + (select count(*) from sos_usuarios) = 0, 'não membro não lê'; end $$;
reset role;
set role anon;
select pg_temp.falha($$select * from sos_chamados$$, 'permission denied');
reset role;
-- Cor exclusiva entre atendentes
select pg_temp.falha($$insert into sos_usuarios (nome, email, perfil, cor, atendente) values ('Y','y@t.com','equipe','#2563EB',true)$$, 'duplicate');
select 'TODOS OS TESTES DO BANCO PASSARAM' as resultado;
