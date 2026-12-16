-- Testes do acesso por usuário (104). Rodar depois de sos_teste.sql.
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

-- usuários antigos ganharam login a partir do e-mail
do $$ begin
  assert (select login from sos_usuarios where id = 'carlos') = 'carlos', 'login derivado do e-mail';
  assert (select count(*) from sos_usuarios where login is null) = 0, 'todos com login';
end $$;

-- novo usuário só com usuário (sem e-mail)
insert into sos_usuarios (id, nome, login, perfil, cor) values ('bia', 'Bia Souza', 'Bia.Souza', 'equipe', '#000010');
do $$ begin assert (select login from sos_usuarios where id = 'bia') = 'bia.souza', 'login em minúsculas'; end $$;
-- usuário repetido e formato inválido
select pg_temp.falha($$insert into sos_usuarios (nome, login, perfil, cor) values ('X', 'bia.souza', 'equipe', '#000011')$$, 'duplicate');
select pg_temp.falha($$insert into sos_usuarios (nome, login, perfil, cor) values ('X', 'com espaço', 'equipe', '#000012')$$, 'sos_usuarios_login_formato');
-- e-mail repetido gera login com sufixo
insert into sos_usuarios (id, nome, email, perfil, cor) values ('carlos2', 'Carlos 2', 'carlos@outra.com', 'equipe', '#000013');
do $$ begin assert (select login from sos_usuarios where id = 'carlos2') = 'carlos-2', 'sufixo no login repetido'; end $$;

-- entra pelo e-mail técnico do usuário
select pg_temp.entrar('bia.souza@usuarios.gestao-sos.local'); set role authenticated;
do $$ begin
  assert public.sos_eu_id() = 'bia', 'reconhece pelo usuário';
  assert public.sos_perfil() = 'equipe', 'perfil pelo usuário';
end $$;
reset role;
-- conta antiga por e-mail real continua valendo
select pg_temp.entrar('carlos@t.com'); set role authenticated;
do $$ begin assert public.sos_eu_id() = 'carlos', 'reconhece pelo e-mail antigo'; end $$;
reset role;
-- desconhecido e inativo não entram
select pg_temp.entrar('ninguem@usuarios.gestao-sos.local'); set role authenticated;
do $$ begin assert public.sos_eu_id() is null, 'desconhecido sem acesso'; end $$;
reset role;
update sos_usuarios set ativo = false where id = 'bia';
select pg_temp.entrar('bia.souza@usuarios.gestao-sos.local'); set role authenticated;
do $$ begin assert public.sos_eu_id() is null, 'inativo sem acesso'; end $$;
reset role;
select 'TESTES DO ACESSO POR USUÁRIO PASSARAM';
