-- Testes da abertura de O.S. (105). Rodar depois de sos_teste.sql.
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

do $$ begin
  assert (select count(*) from sos_filiais where id like 'fi-%' and id in ('fi-belem','fi-brasilia','fi-campo-grande','fi-curitiba','fi-distrito-federal',
    'fi-feira-de-santana','fi-manaus','fi-porto-velho','fi-recife','fi-salvador','fi-sao-paulo','fi-serra-es','fi-uberaba','fi-vitoria-da-conquista')) = 14, 'as 14 filiais';
end $$;

select pg_temp.entrar('carlos@t.com'); set role authenticated;
select pg_temp.falha($$insert into sos_chamados (id, placa, filial_id, descricao) values ('a1','RTY1U23','fi-recife','x')$$, 'carregado ou vazio');
select pg_temp.falha($$insert into sos_chamados (id, placa, filial_id, descricao, carga) values ('a2','RTY1U23','fi-recife','x','meio')$$, 'sos_chamados_carga_valida');
insert into sos_chamados (id, placa, filial_id, descricao, carga, modelo, km) values ('a3','RTY1U23','fi-recife','Pneu','carregado','  Volvo FH 540  ', 512345);
reset role;
do $$ begin
  assert (select carga from sos_chamados where id = 'a3') = 'carregado', 'carga gravada';
  assert (select modelo from sos_chamados where id = 'a3') = 'Volvo FH 540', 'modelo aparado';
end $$;
-- o cache da Sascar não é lido por usuários
select pg_temp.entrar('sup@t.com'); set role authenticated;
select pg_temp.falha($$select * from sos_sascar_frota$$, 'permission denied');
reset role;
select 'TESTES DA ABERTURA DE O.S. PASSARAM';
