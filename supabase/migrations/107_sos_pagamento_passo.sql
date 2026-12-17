-- Gestão SOS · 107: passo "Pagamento" no card (antes de Liberado) e confirmação com comprovante e nota fiscal.
-- - A solicitação pode ser feita com o chamado em andamento (só não em chamado cancelado).
-- - Faturado: informa os dias faturado; o vencimento é a data da solicitação + dias. O valor pode vir depois, com a NF.
-- - PIX: tipo e chave PIX e valor (> 0).
-- - Pago: só com anexo de comprovante de pagamento e de nota fiscal; sem os dois, fica pendente.
-- Idempotente: pode rodar mais de uma vez.

alter table public.sos_pagamentos add column if not exists dias_faturado int;
alter table public.sos_pagamentos drop constraint if exists sos_pagamentos_dias_faturado;
alter table public.sos_pagamentos add constraint sos_pagamentos_dias_faturado check (dias_faturado is null or dias_faturado between 1 and 365);
alter table public.sos_pagamentos drop constraint if exists sos_pagamentos_valor_check;
alter table public.sos_pagamentos drop constraint if exists sos_pagamentos_valor_valido;
alter table public.sos_pagamentos add constraint sos_pagamentos_valor_valido check (valor >= 0 and (status <> 'pago' or valor > 0));
alter table public.sos_pagamentos drop constraint if exists sos_pagamentos_forma;
alter table public.sos_pagamentos add constraint sos_pagamentos_forma check (
  (faturado and vencimento is not null) or (not faturado and pix_tipo is not null and length(trim(pix_chave)) > 0 and valor > 0));

alter table public.sos_anexos add column if not exists documento text not null default '';
alter table public.sos_anexos drop constraint if exists sos_anexos_documento_valido;
alter table public.sos_anexos add constraint sos_anexos_documento_valido check (documento in ('', 'comprovante', 'nota_fiscal'));

-- Comprovante e nota fiscal: só o financeiro (ou supervisor) anexa, e sempre ligados a um pagamento.
create or replace function public.sos_anexo_documento() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.documento <> '' then
    if new.pagamento_id is null then raise exception 'Comprovante e nota fiscal precisam estar ligados a um pagamento.'; end if;
    if not public.sos_financeiro() then raise exception 'Só o financeiro anexa comprovante e nota fiscal.'; end if;
  end if;
  return new;
end $$;
drop trigger if exists sos_anexo_documento on public.sos_anexos;
create trigger sos_anexo_documento before insert on public.sos_anexos for each row execute function public.sos_anexo_documento();

-- Solicitação (substitui a de 103): passo Pagamento antes de liberar; faturado pelos dias.
create or replace function public.sos_pagamento_antes_inserir() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.sos_chamados; eu public.sos_usuarios := public.sos_eu();
begin
  select * into c from public.sos_chamados where id = new.chamado_id;
  if c.id is null then raise exception 'Chamado não encontrado.'; end if;
  if c.etapa = 'cancelado' then raise exception 'Chamado cancelado não tem pagamento.'; end if;
  if new.faturado then
    if new.dias_faturado is null then raise exception 'Faturado: informe os dias faturado.'; end if;
    new.vencimento := current_date + new.dias_faturado;
    new.pix_tipo := null; new.pix_chave := '';
  else
    if new.pix_tipo is null or length(trim(coalesce(new.pix_chave, ''))) = 0 then raise exception 'PIX: informe o tipo e a chave PIX.'; end if;
    if not coalesce(new.valor, 0) > 0 then raise exception 'PIX: informe o valor a pagar.'; end if;
    new.vencimento := null; new.dias_faturado := null;
  end if;
  new.valor := coalesce(new.valor, 0);
  new.numero := nextval('public.sos_pagamento_numero');
  new.placa := c.placa;
  new.solicitante_id := eu.id;
  new.solicitante_nome := coalesce(eu.nome, '');
  new.criado_em := now();
  new.status := 'pendente';
  new.decidido_por := null; new.decidido_em := null; new.motivo := ''; new.pago_em := null; new.custo_id := null;
  return new;
end $$;

-- Decisão (substitui a de 103): pago exige comprovante e nota fiscal; o valor do faturado entra aqui se veio vazio.
create or replace function public.sos_pagamento_antes_alterar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare eu public.sos_usuarios := public.sos_eu(); v_custo text; livres text[] := array['status','decidido_por','decidido_em','motivo','pago_em','custo_id'];
begin
  if not coalesce(eu.perfil in ('supervisor','financeiro'), false) then raise exception 'Só o supervisor ou o financeiro decidem pagamentos.'; end if;
  if old.valor = 0 and new.status = 'pago' then livres := array_append(livres, 'valor'); end if;
  if (to_jsonb(new) - livres) is distinct from (to_jsonb(old) - livres) then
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
    if not exists (select 1 from public.sos_anexos a where a.pagamento_id = old.id and a.documento = 'comprovante') then
      raise exception 'Anexe o comprovante de pagamento. Sem ele o pagamento fica pendente.'; end if;
    if not exists (select 1 from public.sos_anexos a where a.pagamento_id = old.id and a.documento = 'nota_fiscal') then
      raise exception 'Anexe a nota fiscal. Sem ela o pagamento fica pendente.'; end if;
    if not coalesce(new.valor, 0) > 0 then raise exception 'Informe o valor pago (está na nota fiscal).'; end if;
    new.pago_em := least(coalesce(new.pago_em, now()), now());
    insert into public.sos_custos (chamado_id, categoria_id, descricao, fornecedor, valor, data, lancado_por)
    values (old.chamado_id, old.categoria_id, old.servico || ' (pagamento #' || old.numero || ')', old.prestador_nome, new.valor, new.pago_em::date, eu.nome)
    returning id into v_custo;
    new.custo_id := v_custo;
  else
    new.pago_em := null; new.custo_id := null;
  end if;
  return new;
end $$;
