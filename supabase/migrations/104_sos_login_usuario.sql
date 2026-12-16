-- ════════════════════════════════════════════════════════════════════════════
-- Gestão SOS · 104 — acesso por USUÁRIO (um login para cada pessoa)
-- Cada pessoa tem um usuário único (ex.: ana.souza). No Supabase Auth a conta usa o
-- e-mail técnico "<usuário>@usuarios.gestao-sos.local", que nunca recebe mensagens.
-- O e-mail real passa a ser opcional (só contato). Contas antigas por e-mail continuam valendo.
-- Pode rodar mais de uma vez.
-- ════════════════════════════════════════════════════════════════════════════

alter table public.sos_usuarios add column if not exists login text;
alter table public.sos_usuarios alter column email drop not null;

-- Quem já existia ganha um usuário derivado do e-mail (parte antes do @); repetição recebe sufixo.
with base as (
  select id, coalesce(nullif(regexp_replace(lower(split_part(email, '@', 1)), '[^a-z0-9._-]', '', 'g'), ''), 'usuario') as b,
         row_number() over (partition by lower(split_part(email, '@', 1)) order by criado_em, id) as n
  from public.sos_usuarios where login is null
)
update public.sos_usuarios u
   set login = left(case when length(base.b) < 3 then rpad(base.b, 3, '0') else base.b end, 26) || case when base.n > 1 then '-' || base.n else '' end
  from base where u.id = base.id;

-- Cadastro sem usuário (ex.: insert manual só com e-mail) recebe um derivado do e-mail.
create or replace function public.sos_usuario_login_padrao() returns trigger language plpgsql set search_path = '' as $$
declare b text; n int := 1;
begin
  if new.login is not null then new.login := lower(trim(new.login)); return new; end if;
  b := coalesce(nullif(regexp_replace(lower(split_part(coalesce(new.email, new.nome), '@', 1)), '[^a-z0-9._-]', '', 'g'), ''), 'usuario');
  b := left(case when length(b) < 3 then rpad(b, 3, '0') else b end, 26);
  new.login := b;
  while exists (select 1 from public.sos_usuarios where login = new.login and id <> new.id) loop
    n := n + 1; new.login := b || '-' || n;
  end loop;
  return new;
end $$;
drop trigger if exists sos_usuarios_login on public.sos_usuarios;
create trigger sos_usuarios_login before insert or update of login on public.sos_usuarios
  for each row execute function public.sos_usuario_login_padrao();

alter table public.sos_usuarios alter column login set not null;
do $$ begin
  alter table public.sos_usuarios add constraint sos_usuarios_login_formato check (login ~ '^[a-z0-9][a-z0-9._-]{2,29}$');
exception when duplicate_object then null; end $$;
create unique index if not exists sos_usuarios_login_unico on public.sos_usuarios (login);

create or replace function public.sos_dominio_login() returns text language sql immutable as $$ select 'usuarios.gestao-sos.local'::text $$;

-- Quem está chamando: pelo usuário (e-mail técnico) ou, para contas antigas, pelo e-mail real.
create or replace function public.sos_eu() returns public.sos_usuarios
language sql stable security definer set search_path = '' as $$
  select u.* from public.sos_usuarios u
   where u.ativo
     and (   (lower(auth.jwt() ->> 'email') = u.login || '@' || public.sos_dominio_login())
          or (u.email is not null and u.email = lower(auth.jwt() ->> 'email')))
   order by (lower(auth.jwt() ->> 'email') = u.login || '@' || public.sos_dominio_login()) desc
   limit 1;
$$;
