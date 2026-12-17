-- Testes da aba Financeiro (rodar depois de sos_teste.sql e das migrações 103 e 107).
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

insert into sos_usuarios (id, nome, email, perfil, cor) values ('fin','Bia Fin','fin@t.com','financeiro','#000009');
-- chamado do Carlos
select pg_temp.entrar('sup@t.com'); set role authenticated;
insert into sos_chamados (id, placa, filial_id, descricao, carga) values ('p1','QWE1R23','f1','Pneu','vazio');
insert into sos_atualizacoes (chamado_id, tipo, atendente_id, descricao) values ('p1','atribuicao','carlos','');
reset role;

-- 1) financeiro vê todos os chamados, mas não abre chamado nem registra andamento
select pg_temp.entrar('fin@t.com'); set role authenticated;
do $$ begin assert (select count(*) from sos_chamados) = (select count(*) from sos_chamados), 'x'; assert (select count(*) from sos_chamados where id='p1') = 1, 'financeiro vê chamados'; end $$;
select pg_temp.falha($$insert into sos_chamados (id, placa, filial_id, descricao, carga) values ('px','XYZ9876','f2','x','vazio')$$, 'row-level security');
select pg_temp.falha($$insert into sos_atualizacoes (chamado_id, tipo, etapa, descricao) values ('p1','etapa','deslocamento','x')$$, 'Só o supervisor');
reset role;

-- 2) passo "Pagamento" antes de liberar: o responsável solicita com o chamado em andamento; Marcos (não responsável) nunca
select pg_temp.entrar('carlos@t.com'); set role authenticated;
-- PIX sem chave ou sem valor é recusado; faturado sem dias também
select pg_temp.falha($$insert into sos_pagamentos (chamado_id, placa, prestador_nome, servico, valor, faturado, pix_tipo, pix_chave) values ('p1','x','Guincho X','Guincho',500,false,'cpf','')$$, 'chave PIX');
select pg_temp.falha($$insert into sos_pagamentos (chamado_id, placa, prestador_nome, servico, valor, faturado, pix_tipo, pix_chave) values ('p1','x','Guincho X','Guincho',0,false,'cpf','000')$$, 'valor');
select pg_temp.falha($$insert into sos_pagamentos (chamado_id, placa, prestador_nome, servico, valor, faturado) values ('p1','x','Borracharia Y','Pneu',0,true)$$, 'dias faturado');
select pg_temp.falha($$insert into sos_pagamentos (chamado_id, placa, prestador_nome, servico, valor, faturado, dias_faturado) values ('p1','x','Borracharia Y','Pneu',0,true,400)$$, 'sos_pagamentos_dias_faturado');
insert into sos_pagamentos (id, numero, chamado_id, placa, prestador_nome, servico, valor, faturado, pix_tipo, pix_chave, pedido_compra, status, decidido_por)
  values ('pg1', 1, 'p1', 'qualquer', 'Guincho X', 'Guincho até oficina', 500, false, 'cpf', '000.000.000-00', 'PC-1', 'pago', 'eu');
insert into sos_pagamentos (id, chamado_id, placa, prestador_nome, servico, valor, faturado, dias_faturado, vencimento) values ('pg2','p1','x','Borracharia Y','Pneu',200,true,10,current_date + 99);
insert into sos_pagamentos (id, chamado_id, placa, prestador_nome, servico, valor, faturado, dias_faturado) values ('pg3','p1','x','Mecânica Z','Ar',0,true,28);
-- equipe não anexa comprovante nem nota fiscal
select pg_temp.falha($$insert into sos_anexos (chamado_id, pagamento_id, documento, nome, caminho) values ('p1','pg1','comprovante','c.pdf','x/c.pdf')$$, 'Só o financeiro');
insert into sos_atualizacoes (chamado_id, tipo, etapa, descricao) values ('p1','etapa','liberado','Liberado');
update sos_pagamentos set status='aprovado' where id='pg1'; -- RLS: nenhuma linha afetada
reset role;
do $$ begin assert (select status from sos_pagamentos where id='pg1') = 'pendente', 'equipe não aprova'; end $$;
do $$ declare p sos_pagamentos; begin
  select * into p from sos_pagamentos where id='pg1';
  assert p.numero >= 501 and p.status = 'pendente' and p.decidido_por is null, 'número e status forçados';
  assert p.solicitante_nome = 'Carlos' and p.placa = 'QWE1R23', 'solicitante e placa do chamado';
  assert (select numero from sos_pagamentos where id='pg2') > p.numero, 'sequência';
  assert (select vencimento from sos_pagamentos where id='pg2') = current_date + 10, 'vencimento = hoje + dias faturado';
  assert (select valor from sos_pagamentos where id='pg3') = 0, 'faturado sem valor: vem com a NF';
end $$;
select pg_temp.entrar('marcos@t.com'); set role authenticated;
do $$ begin assert (select count(*) from sos_pagamentos) = 0, 'marcos não vê pagamentos do chamado do carlos'; end $$;
select pg_temp.falha($$insert into sos_pagamentos (chamado_id, placa, prestador_nome, servico, valor, faturado, dias_faturado) values ('p1','x','Z','Z',1,true,5)$$, 'row-level security');
reset role;
select pg_temp.entrar('fil1@t.com'); set role authenticated;
do $$ begin assert (select count(*) from sos_pagamentos) = 0, 'filial não vê pagamentos'; end $$;
reset role;

-- 3) financeiro decide: não altera dados; recusa exige motivo; pago lança custo; finalizado não muda; não apaga
select pg_temp.entrar('fin@t.com'); set role authenticated;
do $$ begin assert (select count(*) from sos_pagamentos) = 3, 'financeiro vê todas'; end $$;
select pg_temp.falha($$update sos_pagamentos set valor = 9999, status = 'aprovado' where id='pg1'$$, 'não podem ser alterados');
select pg_temp.falha($$update sos_pagamentos set status = 'recusado' where id='pg2'$$, 'motivo');
-- pago só com comprovante e nota fiscal
select pg_temp.falha($$update sos_pagamentos set status = 'pago' where id='pg1'$$, 'comprovante');
select pg_temp.falha($$insert into sos_anexos (chamado_id, documento, nome, caminho) values ('p1','comprovante','c.pdf','x/c.pdf')$$, 'ligados a um pagamento');
insert into sos_anexos (chamado_id, pagamento_id, documento, nome, caminho) values ('p1','pg1','comprovante','c.pdf','x/c.pdf');
select pg_temp.falha($$update sos_pagamentos set status = 'pago' where id='pg1'$$, 'nota fiscal');
insert into sos_anexos (chamado_id, pagamento_id, documento, nome, caminho) values ('p1','pg1','nota_fiscal','nf.pdf','x/nf.pdf');
update sos_pagamentos set status = 'pago', motivo = 'pago via PIX' where id='pg1';
-- faturado sem valor: o valor entra na confirmação (e só então)
insert into sos_anexos (chamado_id, pagamento_id, documento, nome, caminho) values ('p1','pg3','comprovante','c3.pdf','x/c3.pdf'), ('p1','pg3','nota_fiscal','nf3.pdf','x/nf3.pdf');
select pg_temp.falha($$update sos_pagamentos set status = 'pago' where id='pg3'$$, 'valor pago');
select pg_temp.falha($$update sos_pagamentos set valor = 350 where id='pg3'$$, 'não podem ser alterados');
update sos_pagamentos set status = 'pago', valor = 350 where id='pg3';
update sos_pagamentos set status = 'recusado', motivo = 'valor errado' where id='pg2';
select pg_temp.falha($$update sos_pagamentos set status = 'aprovado' where id='pg2'$$, 'finalizada');
select pg_temp.falha($$delete from sos_pagamentos where id='pg2'$$, 'permission denied');
reset role;
do $$ declare p sos_pagamentos; begin
  select * into p from sos_pagamentos where id='pg1';
  assert p.status = 'pago' and p.decidido_por = 'Bia Fin' and p.pago_em is not null and p.custo_id is not null, 'pago com custo';
  assert (select valor from sos_custos where id = p.custo_id) = 500 and (select fornecedor from sos_custos where id = p.custo_id) = 'Guincho X', 'custo lançado';
  assert (select count(*) from sos_auditoria where entidade='sos_pagamentos' and entidade_id='pg1') >= 2, 'auditoria das decisões';
  assert (select valor from sos_custos where id = (select custo_id from sos_pagamentos where id='pg3')) = 350, 'custo do faturado com o valor da NF';
end $$;
-- equipe não decide
select pg_temp.entrar('carlos@t.com'); set role authenticated;
do $$ begin assert (select count(*) from sos_pagamentos) = 3, 'carlos acompanha as suas'; end $$;
reset role;
select 'TESTES DO FINANCEIRO PASSARAM' as resultado;
