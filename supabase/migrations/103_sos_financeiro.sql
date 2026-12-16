-- Gestão SOS · aba Financeiro: solicitações de pagamento ao prestador.
-- Fluxo: veículo liberado → quem atende (ou o supervisor) solicita → supervisor/analista financeiro aprova,
-- marca como pago (vira custo do chamado) ou recusa com motivo. Nada é apagado; tudo vai para a auditoria.
-- Mesmas regras de sos-app/src/domain/financeiro.ts e permissoes.ts. Idempotente.

-- Perfil "financeiro" (também definido na 101 para instalações novas).
alter table public.sos_usuarios drop constraint if exists sos_usuarios_perfil_check;
alter table public.sos_usuarios add constraint sos_usuarios_perfil_check check (perfil in ('supervisor','equipe','filial','financeiro'));

create or replace function public.sos_financeiro() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.sos_perfil() in ('supervisor','financeiro'), false); $$;
revoke execute on function public.sos_financeiro() from public, anon;
grant execute on function public.sos_financeiro() to authenticated;

create sequence if not exists public.sos_pagamento_numero start 501;

create table if not exists public.sos_pagamentos (
  id text primary key default gen_random_uuid()::text,
  numero int not null unique,
  chamado_id text not null references public.sos_chamados(id),
  placa text not null,
  solicitante_id text references public.sos_usuarios(id),
  solicitante_nome text not null default '',
  criado_em timestamptz not null default now(),
  prestador_nome text not null check (length(trim(prestador_nome)) > 0),
  prestador_documento text not null default '',
  prestador_telefone text not null default '',
  servico text not null check (length(trim(servico)) > 0),
  valor numeric(12,2) not null check (valor > 0),
  categoria_id text references public.sos_categorias_despesa(id),
  faturado boolean not null default false,
  pix_tipo text check (pix_tipo in ('cpf','cnpj','email','telefone','aleatoria')),
  pix_chave text not null default '',
  vencimento date,
  nota_fiscal text not null default '',
  pedido_compra text not null default '',
  observacao text not null default '',
  status text not null default 'pendente' check (status in ('pendente','aprovado','pago','recusado')),
  decidido_por text,
  decidido_em timestamptz,
  motivo text not null default '',
  pago_em timestamptz,
  custo_id text references public.sos_custos(id),
  constraint sos_pagamentos_forma check (
    (faturado and vencimento is not null) or (not faturado and pix_tipo is not null and length(trim(pix_chave)) > 0))
);
create index if not exists sos_pagamentos_chamado on public.sos_pagamentos (chamado_id);
create index if not exists sos_pagamentos_status on public.sos_pagamentos (status, criado_em);

alter table public.sos_anexos add column if not exists pagamento_id text references public.sos_pagamentos(id);

-- Solicitação: número da sequência, solicitante = quem está logado, sempre começa "pendente", só com veículo liberado.
create or replace function public.sos_pagamento_antes_inserir() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.sos_chamados; eu public.sos_usuarios := public.sos_eu();
begin
  select * into c from public.sos_chamados where id = new.chamado_id;
  if c.id is null then raise exception 'Chamado não encontrado.'; end if;
  if c.etapa not in ('liberado','encerrado') then raise exception 'Só é possível solicitar pagamento depois que o veículo foi liberado.'; end if;
  if new.faturado and new.vencimento is null then raise exception 'Serviço faturado: informe o vencimento.'; end if;
  if not new.faturado and (new.pix_tipo is null or length(trim(coalesce(new.pix_chave, ''))) = 0) then
    raise exception 'Pagamento por PIX: informe o tipo e a chave PIX.'; end if;
  new.numero := nextval('public.sos_pagamento_numero');
  new.placa := c.placa;
  new.solicitante_id := eu.id;
  new.solicitante_nome := coalesce(eu.nome, '');
  new.criado_em := now();
  new.status := 'pendente';
  new.decidido_por := null; new.decidido_em := null; new.motivo := ''; new.pago_em := null; new.custo_id := null;
  if new.faturado then new.pix_tipo := null; new.pix_chave := ''; else new.vencimento := null; end if;
  return new;
end $$;
drop trigger if exists sos_pagamento_bi on public.sos_pagamentos;
create trigger sos_pagamento_bi before insert on public.sos_pagamentos for each row execute function public.sos_pagamento_antes_inserir();

-- Decisão: só muda status e os campos da decisão; pago e recusado são finais; pago lança o custo do chamado.
create or replace function public.sos_pagamento_antes_alterar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare eu public.sos_usuarios := public.sos_eu(); v_custo text;
begin
  if not coalesce(eu.perfil in ('supervisor','financeiro'), false) then raise exception 'Só o supervisor ou o financeiro decidem pagamentos.'; end if;
  if (to_jsonb(new) - array['status','decidido_por','decidido_em','motivo','pago_em','custo_id'])
     is distinct from (to_jsonb(old) - array['status','decidido_por','decidido_em','motivo','pago_em','custo_id']) then
    raise exception 'Os dados da solicitação não podem ser alterados; recuse e peça uma nova.';
  end if;
  if old.status in ('pago','recusado') then raise exception 'Esta solicitação já foi finalizada.'; end if;
  if new.status = old.status then raise exception 'Status inalterado.'; end if;
  if new.status = 'pendente' then raise exception 'Não é possível voltar para pendente.'; end if;
  if new.status = 'recusado' and length(trim(coalesce(new.motivo, ''))) = 0 then raise exception 'Informe o motivo da recusa.'; end if;
  new.decidido_por := eu.nome;
  new.decidido_em := now();
  new.motivo := coalesce(new.motivo, '');
  if new.status = 'pago' then
    -- data informada de quando o pagamento saiu (nunca no futuro); sem data, agora
    new.pago_em := least(coalesce(new.pago_em, now()), now());
    insert into public.sos_custos (chamado_id, categoria_id, descricao, fornecedor, valor, data, lancado_por)
    values (old.chamado_id, old.categoria_id, old.servico || ' (pagamento #' || old.numero || ')', old.prestador_nome, old.valor, new.pago_em::date, eu.nome)
    returning id into v_custo;
    new.custo_id := v_custo;
  else
    new.pago_em := null; new.custo_id := null;
  end if;
  return new;
end $$;
drop trigger if exists sos_pagamento_bu on public.sos_pagamentos;
create trigger sos_pagamento_bu before update on public.sos_pagamentos for each row execute function public.sos_pagamento_antes_alterar();

drop trigger if exists sos_pagamentos_aud on public.sos_pagamentos;
create trigger sos_pagamentos_aud after insert or update or delete on public.sos_pagamentos for each row execute function public.sos_auditar();

-- Permissões
alter table public.sos_pagamentos enable row level security;
revoke all on public.sos_pagamentos from anon;
grant select, insert, update on public.sos_pagamentos to authenticated;
revoke delete on public.sos_pagamentos from authenticated;
grant usage on sequence public.sos_pagamento_numero to authenticated;

drop policy if exists sos_pagamentos_ler on public.sos_pagamentos;
create policy sos_pagamentos_ler on public.sos_pagamentos for select to authenticated using (
  (select public.sos_financeiro()) or ((select public.sos_perfil()) = 'equipe' and public.sos_ve_chamado_id(chamado_id)));
drop policy if exists sos_pagamentos_solicitar on public.sos_pagamentos;
create policy sos_pagamentos_solicitar on public.sos_pagamentos for insert to authenticated
  with check (public.sos_atualiza_chamado_id(chamado_id));
drop policy if exists sos_pagamentos_decidir on public.sos_pagamentos;
create policy sos_pagamentos_decidir on public.sos_pagamentos for update to authenticated
  using ((select public.sos_financeiro())) with check ((select public.sos_financeiro()));

-- Tempo real
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.sos_pagamentos;
    exception when duplicate_object then null; end;
  end if;
end $$;
