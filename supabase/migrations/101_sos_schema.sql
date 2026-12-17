-- ════════════════════════════════════════════════════════════════════════════
-- Sistema de Gestão SOS — estrutura do banco (independente do painel antigo).
-- Tabelas com prefixo sos_. Idempotente: pode rodar mais de uma vez.
--
-- Perfis (sos_usuarios.perfil):
--   supervisor → tudo: cadastros, configurações, relatórios, auditoria, todos os chamados
--   equipe     → vê os chamados sob sua responsabilidade e os sem responsável; atualiza os seus;
--                pode assumir um chamado sem responsável
--   filial     → abre chamados e consulta os veículos e chamados da própria filial
-- Quem não tem linha ativa em sos_usuarios (ligada ao e-mail do login) não lê nada.
--
-- Regras que ficam no banco (não dependem da tela):
--   · número do chamado automático (sequência a partir de 1001)
--   · linha do tempo só acrescenta: não há UPDATE nem DELETE em sos_atualizacoes
--   · o relógio de inatividade só é zerado por atualização operacional válida, mudança de etapa
--     ou justificativa de espera (se a configuração permitir); observação administrativa não zera
--   · toda inclusão, alteração e exclusão grava sos_auditoria
--   · notificações (WhatsApp) ficam em sos_notificacoes com status "nao_configurado" enquanto a
--     integração não estiver ativa: nada é enviado de verdade sem configuração
-- ════════════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ── Usuários e perfis ───────────────────────────────────────────────────────
create table if not exists public.sos_usuarios (
  id         text primary key default gen_random_uuid()::text,
  nome       text not null,
  email      text not null unique check (email = lower(email)),
  perfil     text not null default 'filial' check (perfil in ('supervisor','adm','equipe','filial','financeiro')),
  cor        text not null default '#64748b' check (cor ~ '^#[0-9a-fA-F]{6}$'),
  atendente  boolean not null default false,
  filial_id  text,
  telefone   text not null default '',
  ativo      boolean not null default true,
  criado_em  timestamptz not null default now()
);
-- Cor exclusiva entre os atendentes ativos (identificação visual nos cards e no mapa).
create unique index if not exists sos_usuarios_cor_atendente on public.sos_usuarios (lower(cor)) where atendente and ativo;

-- ── Cadastros ───────────────────────────────────────────────────────────────
create table if not exists public.sos_filiais (
  id text primary key default gen_random_uuid()::text, nome text not null, cidade text not null default '', uf text not null default '',
  telefone text not null default '', lat double precision, lng double precision, ativo boolean not null default true
);
create table if not exists public.sos_motoristas (
  id text primary key default gen_random_uuid()::text, nome text not null, telefone text not null default '',
  filial_id text references public.sos_filiais(id), ativo boolean not null default true
);
create table if not exists public.sos_marcas (id text primary key default gen_random_uuid()::text, nome text not null unique);
create table if not exists public.sos_tipos_veiculo (
  id text primary key default gen_random_uuid()::text, nome text not null unique,
  desenho text not null default 'caminhao' check (desenho in ('van','caminhao','cavalo','carreta','guincho','prancha','leve','onibus'))
);
create table if not exists public.sos_modelos (
  id text primary key default gen_random_uuid()::text, marca_id text not null references public.sos_marcas(id), nome text not null,
  tipo_veiculo_id text references public.sos_tipos_veiculo(id)
);
create table if not exists public.sos_veiculos (
  id text primary key default gen_random_uuid()::text,
  placa text not null unique check (placa ~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$'),
  marca_id text references public.sos_marcas(id), modelo_id text references public.sos_modelos(id), ano int,
  tipo_veiculo_id text references public.sos_tipos_veiculo(id), filial_id text references public.sos_filiais(id),
  km int, motorista_id text references public.sos_motoristas(id),
  situacao text not null default 'ativo' check (situacao in ('ativo','manutencao','inativo')),
  demo boolean not null default false
);
create table if not exists public.sos_tipos_ocorrencia (id text primary key default gen_random_uuid()::text, nome text not null unique, ativo boolean not null default true);
create table if not exists public.sos_categorias_despesa (id text primary key default gen_random_uuid()::text, nome text not null unique);
create table if not exists public.sos_responsaveis (
  id text primary key default gen_random_uuid()::text, nome text not null, cargo text not null default '', telefone text not null default '',
  email text not null default '', filial_id text references public.sos_filiais(id)
);
do $$ begin
  alter table public.sos_usuarios add constraint sos_usuarios_filial_fk foreign key (filial_id) references public.sos_filiais(id);
exception when duplicate_object then null; end $$;

-- ── Configuração (linha única) ──────────────────────────────────────────────
create table if not exists public.sos_config (
  id int primary key default 1 check (id = 1),
  limite_atencao int not null default 30,
  limite_alerta int not null default 60,
  limite_critico int not null default 120,
  justificativa_suspende boolean not null default true,
  justificativa_max_min int not null default 240,
  whatsapp_ativo boolean not null default false,
  whatsapp_destinos text not null default '',
  whatsapp_eventos text[] not null default array['novo_chamado','responsavel_atribuido','mudanca_status','chamado_critico','sem_atualizacao','veiculo_liberado'],
  gps_ativo boolean not null default false,
  constraint sos_config_limites check (limite_atencao > 0 and limite_atencao < limite_alerta and limite_alerta < limite_critico),
  constraint sos_config_just check (justificativa_max_min > 0)
);
insert into public.sos_config (id) values (1) on conflict do nothing;

-- ── Chamados ────────────────────────────────────────────────────────────────
create sequence if not exists public.sos_chamado_numero start 1001;
create table if not exists public.sos_chamados (
  id text primary key default gen_random_uuid()::text,
  numero int not null unique,              -- atribuído pelo gatilho sos_chamado_bi
  veiculo_id text references public.sos_veiculos(id),
  placa text not null,
  filial_id text references public.sos_filiais(id),
  motorista_nome text not null default '', motorista_telefone text not null default '',
  tipo_veiculo_id text references public.sos_tipos_veiculo(id), km int,
  local_descricao text not null default '', lat double precision, lng double precision,
  tipo_ocorrencia_id text references public.sos_tipos_ocorrencia(id),
  descricao text not null default '',
  aberto_em timestamptz not null default now(),
  aberto_por text references public.sos_usuarios(id),
  atendente_id text references public.sos_usuarios(id),
  prioridade text not null default 'media' check (prioridade in ('baixa','media','alta','urgente')),
  etapa text not null default 'aberto' check (etapa in ('aberto','equipe_acionada','responsavel_atribuido','deslocamento','chegada','diagnostico','execucao','aguardando','liberado','encerrado','cancelado')),
  ultima_valida_em timestamptz not null default now(),
  espera_ate timestamptz, espera_motivo text,
  liberado_em timestamptz, encerrado_em timestamptz,
  demo boolean not null default false
);
create index if not exists sos_chamados_etapa on public.sos_chamados (etapa);
create index if not exists sos_chamados_placa on public.sos_chamados (placa);

create table if not exists public.sos_atualizacoes (
  id text primary key default gen_random_uuid()::text,
  chamado_id text not null references public.sos_chamados(id),
  tipo text not null check (tipo in ('etapa','operacional','justificativa','observacao','atribuicao','correcao')),
  etapa text, descricao text not null default '',
  usuario_id text references public.sos_usuarios(id), usuario_nome text not null default '',
  criado_em timestamptz not null default now(),
  lat double precision, lng double precision,
  valida boolean not null default false,
  corrige_id text references public.sos_atualizacoes(id),
  espera_ate timestamptz,
  atendente_id text references public.sos_usuarios(id)
);
create index if not exists sos_atualizacoes_chamado on public.sos_atualizacoes (chamado_id, criado_em);

create table if not exists public.sos_reportes (
  id text primary key default gen_random_uuid()::text,
  veiculo_id text references public.sos_veiculos(id), placa text not null,
  usuario_id text references public.sos_usuarios(id), usuario_nome text not null default '',
  criado_em timestamptz not null default now(),
  tipo_ocorrencia_id text references public.sos_tipos_ocorrencia(id),
  descricao text not null default '', campos jsonb not null default '[]'::jsonb,
  chamado_id text references public.sos_chamados(id)
);
create index if not exists sos_reportes_placa on public.sos_reportes (placa);

create table if not exists public.sos_anexos (
  id text primary key default gen_random_uuid()::text,
  chamado_id text references public.sos_chamados(id), atualizacao_id text references public.sos_atualizacoes(id),
  reporte_id text references public.sos_reportes(id),
  nome text not null, mime text not null default '', tamanho bigint not null default 0, caminho text not null,
  enviado_por text not null default '', criado_em timestamptz not null default now()
);

create table if not exists public.sos_custos (
  id text primary key default gen_random_uuid()::text,
  chamado_id text not null references public.sos_chamados(id),
  categoria_id text references public.sos_categorias_despesa(id),
  descricao text not null default '', fornecedor text not null default '',
  valor numeric(12,2) not null check (valor >= 0), data date not null default current_date,
  lancado_por text not null default '', criado_em timestamptz not null default now()
);

create table if not exists public.sos_posicoes (
  id text primary key default gen_random_uuid()::text,
  chamado_id text references public.sos_chamados(id), placa text not null,
  lat double precision not null check (lat between -90 and 90), lng double precision not null check (lng between -180 and 180),
  fonte text not null check (fonte in ('gps','celular','manual','demo')),
  registrado_em timestamptz not null default now(), usuario_nome text not null default ''
);
create index if not exists sos_posicoes_chamado on public.sos_posicoes (chamado_id, registrado_em desc);

create table if not exists public.sos_notificacoes (
  id text primary key default gen_random_uuid()::text,
  evento text not null, chamado_id text references public.sos_chamados(id),
  destino text not null default '', mensagem text not null default '',
  status text not null default 'nao_configurado' check (status in ('nao_configurado','pendente','enviado','erro')),
  criado_em timestamptz not null default now(), detalhe text not null default ''
);

create table if not exists public.sos_auditoria (
  id bigserial primary key,
  usuario_nome text not null default '', acao text not null, entidade text not null, entidade_id text not null default '',
  antes jsonb, depois jsonb, criado_em timestamptz not null default now()
);

-- ── Quem está chamando ──────────────────────────────────────────────────────
create or replace function public.sos_eu() returns public.sos_usuarios
language sql stable security definer set search_path = '' as $$
  select u.* from public.sos_usuarios u where u.email = lower(auth.jwt() ->> 'email') and u.ativo limit 1;
$$;
create or replace function public.sos_eu_id() returns text language sql stable security definer set search_path = '' as $$ select (public.sos_eu()).id; $$;
create or replace function public.sos_perfil() returns text language sql stable security definer set search_path = '' as $$ select (public.sos_eu()).perfil; $$;
create or replace function public.sos_minha_filial() returns text language sql stable security definer set search_path = '' as $$ select (public.sos_eu()).filial_id; $$;
create or replace function public.sos_membro() returns boolean language sql stable security definer set search_path = '' as $$ select public.sos_perfil() is not null; $$;
create or replace function public.sos_supervisor() returns boolean language sql stable security definer set search_path = '' as $$ select coalesce(public.sos_perfil() = 'supervisor', false); $$;

-- Quem vê o chamado (mesma regra de src/domain/permissoes.ts → podeVerChamado).
create or replace function public.sos_ve_chamado(p_atendente text, p_filial text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case public.sos_perfil()
    when 'supervisor' then true
    when 'financeiro' then true
    when 'equipe' then p_atendente is null or p_atendente = public.sos_eu_id()
    when 'filial' then p_filial is not null and p_filial = public.sos_minha_filial()
    else false end;
$$;
create or replace function public.sos_ve_chamado_id(p_chamado text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select public.sos_ve_chamado(c.atendente_id, c.filial_id) from public.sos_chamados c where c.id = p_chamado), false);
$$;
-- Quem registra andamento operacional: supervisor, ou a equipe responsável.
create or replace function public.sos_atualiza_chamado_id(p_chamado text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.sos_supervisor() or exists (
    select 1 from public.sos_chamados c where c.id = p_chamado and public.sos_perfil() = 'equipe' and c.atendente_id = public.sos_eu_id());
$$;

revoke execute on function public.sos_eu(), public.sos_eu_id(), public.sos_perfil(), public.sos_minha_filial(), public.sos_membro(),
  public.sos_supervisor(), public.sos_ve_chamado(text,text), public.sos_ve_chamado_id(text), public.sos_atualiza_chamado_id(text) from public, anon;
grant execute on function public.sos_eu(), public.sos_eu_id(), public.sos_perfil(), public.sos_minha_filial(), public.sos_membro(),
  public.sos_supervisor(), public.sos_ve_chamado(text,text), public.sos_ve_chamado_id(text), public.sos_atualiza_chamado_id(text) to authenticated;

-- ── Auditoria (gatilho genérico) ────────────────────────────────────────────
create or replace function public.sos_auditar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_nome text := coalesce((public.sos_eu()).nome, auth.jwt() ->> 'email', 'sistema');
begin
  insert into public.sos_auditoria (usuario_nome, acao, entidade, entidade_id, antes, depois)
  values (v_nome, case tg_op when 'INSERT' then 'inserir' when 'UPDATE' then 'alterar' else 'excluir' end,
          tg_table_name, coalesce(case when tg_op = 'DELETE' then old.id else new.id end::text, ''),
          case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

do $$ declare t text; begin
  foreach t in array array['sos_usuarios','sos_filiais','sos_motoristas','sos_marcas','sos_modelos','sos_tipos_veiculo','sos_veiculos',
    'sos_tipos_ocorrencia','sos_categorias_despesa','sos_responsaveis','sos_chamados','sos_atualizacoes','sos_reportes','sos_anexos','sos_custos']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_aud', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.sos_auditar()', t || '_aud', t);
  end loop;
end $$;

create or replace function public.sos_auditar_config() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.sos_auditoria (usuario_nome, acao, entidade, entidade_id, antes, depois)
  values (coalesce((public.sos_eu()).nome, 'sistema'), 'alterar', 'config', 'geral', to_jsonb(old), to_jsonb(new));
  return new;
end $$;
drop trigger if exists sos_config_aud on public.sos_config;
create trigger sos_config_aud after update on public.sos_config for each row execute function public.sos_auditar_config();

-- ── Chamado: campos que o banco decide ─────────────────────────────────────
create or replace function public.sos_chamado_antes_inserir() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.numero := nextval('public.sos_chamado_numero');
  new.aberto_em := now(); new.ultima_valida_em := now();
  new.aberto_por := public.sos_eu_id();
  new.etapa := 'aberto'; new.atendente_id := null;          -- o responsável entra por uma atribuição na linha do tempo
  new.espera_ate := null; new.espera_motivo := null; new.liberado_em := null; new.encerrado_em := null;
  new.placa := upper(regexp_replace(new.placa, '[^A-Za-z0-9]', '', 'g'));
  return new;
end $$;
drop trigger if exists sos_chamado_bi on public.sos_chamados;
create trigger sos_chamado_bi before insert on public.sos_chamados for each row execute function public.sos_chamado_antes_inserir();

create or replace function public.sos_chamado_depois_inserir() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.sos_atualizacoes (chamado_id, tipo, etapa, descricao, usuario_id, usuario_nome, criado_em, lat, lng, valida)
  values (new.id, 'etapa', 'aberto', 'Chamado aberto: ' || new.descricao, new.aberto_por,
          coalesce((select u.nome from public.sos_usuarios u where u.id = new.aberto_por), ''), new.aberto_em, new.lat, new.lng, true);
  return new;
end $$;
drop trigger if exists sos_chamado_ai on public.sos_chamados;
create trigger sos_chamado_ai after insert on public.sos_chamados for each row execute function public.sos_chamado_depois_inserir();

-- Campos operacionais só mudam pela linha do tempo (o supervisor edita os dados descritivos).
create or replace function public.sos_chamado_antes_alterar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('sos.via_linha_do_tempo', true) is distinct from 'sim' then
    if new.etapa is distinct from old.etapa or new.atendente_id is distinct from old.atendente_id
       or new.ultima_valida_em is distinct from old.ultima_valida_em or new.espera_ate is distinct from old.espera_ate
       or new.numero is distinct from old.numero or new.aberto_em is distinct from old.aberto_em
       or new.liberado_em is distinct from old.liberado_em or new.encerrado_em is distinct from old.encerrado_em then
      raise exception 'Etapa, responsável e horários do chamado mudam só pela linha do tempo (ADICIONAR ATUALIZAÇÃO).';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists sos_chamado_bu on public.sos_chamados;
create trigger sos_chamado_bu before update on public.sos_chamados for each row execute function public.sos_chamado_antes_alterar();

-- ── Linha do tempo: validação, efeito no chamado, só acrescenta ────────────
create or replace function public.sos_atualizacao_antes_inserir() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.sos_chamados; cfg public.sos_config; v_max timestamptz;
begin
  select * into c from public.sos_chamados where id = new.chamado_id for update;
  if not found then raise exception 'Chamado não encontrado.'; end if;
  select * into cfg from public.sos_config where id = 1;
  new.criado_em := now();
  if public.sos_eu_id() is not null then
    new.usuario_id := public.sos_eu_id();
    new.usuario_nome := (public.sos_eu()).nome;
  end if;
  if c.etapa in ('encerrado','cancelado') and new.tipo not in ('observacao','correcao') then
    raise exception 'Chamado encerrado: só é possível registrar observação ou correção.';
  end if;
  if new.tipo = 'etapa' and new.etapa = 'aberto' then
    -- Registro de abertura: só o gatilho da abertura do chamado grava, e uma vez.
    if exists (select 1 from public.sos_atualizacoes a where a.chamado_id = c.id) then
      raise exception 'Não é possível voltar para "Chamado aberto".';
    end if;
    new.valida := true;
    return new;
  end if;
  if new.tipo = 'etapa' then
    if new.etapa is null then raise exception 'Escolha a etapa.'; end if;
    if new.etapa = c.etapa then raise exception 'O chamado já está nesta etapa.'; end if;
  end if;
  if new.tipo <> 'atribuicao' and btrim(new.descricao) = '' then raise exception 'Descreva a atualização.'; end if;
  if new.tipo = 'correcao' and new.corrige_id is null then raise exception 'Indique o registro corrigido.'; end if;
  if new.tipo <> 'justificativa' then new.espera_ate := null; end if;
  if new.tipo = 'justificativa' then
    if new.espera_ate is null or new.espera_ate <= now() then raise exception 'O prazo da espera precisa estar no futuro.'; end if;
    v_max := now() + make_interval(mins => cfg.justificativa_max_min);
    if new.espera_ate > v_max then new.espera_ate := v_max; end if;
  end if;
  -- Quem pode registrar cada tipo (o RLS já filtra; aqui a regra fica explícita).
  if new.tipo in ('etapa','operacional','justificativa') and public.sos_eu_id() is not null
     and not public.sos_atualiza_chamado_id(c.id) then
    raise exception 'Só o supervisor ou o atendente responsável registram andamento.';
  end if;
  -- Validade: a tela não decide. Observação, correção e troca de responsável não zeram o relógio.
  new.valida := case new.tipo when 'etapa' then true when 'operacional' then true
    when 'justificativa' then cfg.justificativa_suspende
    when 'atribuicao' then (new.atendente_id is not null and c.etapa in ('aberto','equipe_acionada'))
    else false end;
  if new.tipo = 'atribuicao' and new.descricao = '' then
    new.descricao := 'Responsável: ' || coalesce((select u.nome from public.sos_usuarios u where u.id = new.atendente_id), 'sem responsável');
  end if;
  return new;
end $$;
drop trigger if exists sos_atualizacao_bi on public.sos_atualizacoes;
create trigger sos_atualizacao_bi before insert on public.sos_atualizacoes for each row execute function public.sos_atualizacao_antes_inserir();

create or replace function public.sos_atualizacao_depois_inserir() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cfg public.sos_config;
begin
  if new.tipo = 'etapa' and new.etapa = 'aberto' then return new; end if;   -- registro de abertura
  select * into cfg from public.sos_config where id = 1;
  perform set_config('sos.via_linha_do_tempo', 'sim', true);
  update public.sos_chamados c set
    etapa = case when new.tipo = 'etapa' then new.etapa
                 when new.tipo = 'atribuicao' and new.atendente_id is not null and c.etapa in ('aberto','equipe_acionada') then 'responsavel_atribuido'
                 else c.etapa end,
    atendente_id = case when new.tipo = 'atribuicao' then new.atendente_id else c.atendente_id end,
    liberado_em = case when new.tipo = 'etapa' and new.etapa in ('liberado','encerrado') then coalesce(c.liberado_em, new.criado_em) else c.liberado_em end,
    encerrado_em = case when new.tipo = 'etapa' and new.etapa in ('encerrado','cancelado') then new.criado_em else c.encerrado_em end,
    ultima_valida_em = case when new.valida then new.criado_em else c.ultima_valida_em end,
    espera_ate = case when new.tipo = 'justificativa' and cfg.justificativa_suspende then new.espera_ate
                      when new.valida then null else c.espera_ate end,
    espera_motivo = case when new.tipo = 'justificativa' and cfg.justificativa_suspende then new.descricao
                         when new.valida then null else c.espera_motivo end
  where c.id = new.chamado_id;
  perform set_config('sos.via_linha_do_tempo', '', true);
  return new;
end $$;
drop trigger if exists sos_atualizacao_ai on public.sos_atualizacoes;
create trigger sos_atualizacao_ai after insert on public.sos_atualizacoes for each row execute function public.sos_atualizacao_depois_inserir();

create or replace function public.sos_bloquear_alteracao() returns trigger language plpgsql as $$
begin raise exception 'Registros históricos não podem ser alterados nem apagados. Registre uma correção.'; end $$;
drop trigger if exists sos_atualizacao_imutavel on public.sos_atualizacoes;
create trigger sos_atualizacao_imutavel before update or delete on public.sos_atualizacoes for each row execute function public.sos_bloquear_alteracao();
drop trigger if exists sos_auditoria_imutavel on public.sos_auditoria;
create trigger sos_auditoria_imutavel before update or delete on public.sos_auditoria for each row execute function public.sos_bloquear_alteracao();
drop trigger if exists sos_reporte_imutavel on public.sos_reportes;
create trigger sos_reporte_imutavel before update or delete on public.sos_reportes for each row execute function public.sos_bloquear_alteracao();

-- ── Notificações (WhatsApp) ─────────────────────────────────────────────────
create or replace function public.sos_enfileirar(p_evento text, c public.sos_chamados, p_msg text) returns void
language plpgsql security definer set search_path = '' as $$
declare cfg public.sos_config;
begin
  select * into cfg from public.sos_config where id = 1;
  if not (p_evento = any (cfg.whatsapp_eventos)) then return; end if;
  insert into public.sos_notificacoes (evento, chamado_id, destino, mensagem, status, detalhe)
  values (p_evento, c.id, cfg.whatsapp_destinos, p_msg,
          case when cfg.whatsapp_ativo then 'pendente' else 'nao_configurado' end,
          case when cfg.whatsapp_ativo then '' else 'Integração WhatsApp não configurada: mensagem NÃO enviada.' end);
end $$;

create or replace function public.sos_notificar_chamado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare base text := 'SOS #' || new.numero || ' · ' || new.placa;
begin
  if tg_op = 'INSERT' then
    perform public.sos_enfileirar('novo_chamado', new, base || ': novo chamado aberto. ' || left(new.descricao, 120));
    return new;
  end if;
  if new.atendente_id is not null and new.atendente_id is distinct from old.atendente_id then
    perform public.sos_enfileirar('responsavel_atribuido', new, base || ': responsável ' ||
      coalesce((select u.nome from public.sos_usuarios u where u.id = new.atendente_id), '') || '.');
  end if;
  if new.etapa is distinct from old.etapa then
    if new.etapa = 'liberado' then perform public.sos_enfileirar('veiculo_liberado', new, base || ': veículo liberado.');
    else perform public.sos_enfileirar('mudanca_status', new, base || ': etapa "' || new.etapa || '".'); end if;
  end if;
  return new;
end $$;
drop trigger if exists sos_chamado_notif on public.sos_chamados;
create trigger sos_chamado_notif after insert or update on public.sos_chamados for each row execute function public.sos_notificar_chamado();

-- Verificação periódica (pg_cron, a cada 5 min): chamados críticos e sem atualização.
-- Uma notificação por chamado e por episódio (nova só depois de outra atualização válida).
create or replace function public.sos_verificar_alertas() returns int
language plpgsql security definer set search_path = '' as $$
declare cfg public.sos_config; c public.sos_chamados; v_ref timestamptz; v_min int; n int := 0; v_ev text;
begin
  select * into cfg from public.sos_config where id = 1;
  for c in select * from public.sos_chamados where etapa not in ('liberado','encerrado','cancelado') loop
    if cfg.justificativa_suspende and c.espera_ate is not null and c.espera_ate > now() then continue; end if;
    v_ref := greatest(c.ultima_valida_em, case when cfg.justificativa_suspende then c.espera_ate end);
    v_min := floor(extract(epoch from now() - v_ref) / 60);
    v_ev := case when v_min >= cfg.limite_critico then 'chamado_critico' when v_min >= cfg.limite_alerta then 'sem_atualizacao' end;
    if v_ev is null then continue; end if;
    if exists (select 1 from public.sos_notificacoes x where x.chamado_id = c.id and x.evento = v_ev and x.criado_em >= v_ref) then continue; end if;
    perform public.sos_enfileirar(v_ev, c, 'SOS #' || c.numero || ' · ' || c.placa || case v_ev when 'chamado_critico'
      then ': chamado CRÍTICO, ' else ': sem atualização operacional há ' end || v_min || ' min.');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.sos_verificar_alertas(), public.sos_enfileirar(text, public.sos_chamados, text) from public, anon, authenticated;

-- ── RLS ─────────────────────────────────────────────────────────────────────
do $$ declare t text; begin
  foreach t in array array['sos_usuarios','sos_filiais','sos_motoristas','sos_marcas','sos_modelos','sos_tipos_veiculo','sos_veiculos',
    'sos_tipos_ocorrencia','sos_categorias_despesa','sos_responsaveis','sos_config','sos_chamados','sos_atualizacoes','sos_reportes',
    'sos_anexos','sos_custos','sos_posicoes','sos_notificacoes','sos_auditoria']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
  -- Cadastros: todos os membros leem; só o supervisor grava.
  foreach t in array array['sos_usuarios','sos_filiais','sos_motoristas','sos_marcas','sos_modelos','sos_tipos_veiculo',
    'sos_tipos_ocorrencia','sos_categorias_despesa','sos_responsaveis']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_ler', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.sos_membro()))', t || '_ler', t);
    execute format('drop policy if exists %I on public.%I', t || '_gravar', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select public.sos_supervisor())) with check ((select public.sos_supervisor()))', t || '_gravar', t);
  end loop;
end $$;
grant usage on sequence public.sos_chamado_numero, public.sos_auditoria_id_seq to authenticated;
-- Histórico só acrescenta: sem UPDATE/DELETE para os usuários (o gatilho também barra).
revoke update, delete on public.sos_atualizacoes, public.sos_reportes, public.sos_auditoria, public.sos_notificacoes, public.sos_posicoes, public.sos_anexos from authenticated;
revoke insert on public.sos_auditoria, public.sos_notificacoes from authenticated;
revoke delete on public.sos_chamados from authenticated;

drop policy if exists sos_config_ler on public.sos_config;
create policy sos_config_ler on public.sos_config for select to authenticated using ((select public.sos_membro()));
drop policy if exists sos_config_gravar on public.sos_config;
create policy sos_config_gravar on public.sos_config for update to authenticated using ((select public.sos_supervisor())) with check ((select public.sos_supervisor()));

-- Veículos: supervisor e equipe veem todos; filial, só os seus. Grava só o supervisor.
drop policy if exists sos_veiculos_ler on public.sos_veiculos;
create policy sos_veiculos_ler on public.sos_veiculos for select to authenticated
  using ((select public.sos_perfil()) in ('supervisor','equipe') or filial_id = (select public.sos_minha_filial()));
drop policy if exists sos_veiculos_gravar on public.sos_veiculos;
create policy sos_veiculos_gravar on public.sos_veiculos for all to authenticated using ((select public.sos_supervisor())) with check ((select public.sos_supervisor()));

-- Chamados
drop policy if exists sos_chamados_ler on public.sos_chamados;
create policy sos_chamados_ler on public.sos_chamados for select to authenticated using (public.sos_ve_chamado(atendente_id, filial_id));
drop policy if exists sos_chamados_abrir on public.sos_chamados;
create policy sos_chamados_abrir on public.sos_chamados for insert to authenticated
  with check ((select public.sos_membro()) and (select public.sos_perfil()) <> 'financeiro' and ((select public.sos_perfil()) <> 'filial' or filial_id = (select public.sos_minha_filial())));
drop policy if exists sos_chamados_editar on public.sos_chamados;
create policy sos_chamados_editar on public.sos_chamados for update to authenticated
  using ((select public.sos_supervisor())) with check ((select public.sos_supervisor()));
-- (sem política de DELETE: chamado não é apagado; cancela-se pela linha do tempo)

-- Linha do tempo: lê quem vê o chamado; grava conforme o tipo; nunca altera nem apaga.
drop policy if exists sos_atualizacoes_ler on public.sos_atualizacoes;
create policy sos_atualizacoes_ler on public.sos_atualizacoes for select to authenticated using (public.sos_ve_chamado_id(chamado_id));
drop policy if exists sos_atualizacoes_gravar on public.sos_atualizacoes;
create policy sos_atualizacoes_gravar on public.sos_atualizacoes for insert to authenticated with check (
  public.sos_ve_chamado_id(chamado_id) and (
    tipo in ('observacao','correcao')
    or (tipo in ('etapa','operacional','justificativa') and public.sos_atualiza_chamado_id(chamado_id))
    or (tipo = 'atribuicao' and ((select public.sos_supervisor()) or (
        (select public.sos_perfil()) = 'equipe' and atendente_id = (select public.sos_eu_id())
        and exists (select 1 from public.sos_chamados c where c.id = chamado_id and c.atendente_id is null))))
  ));

-- Reportes por placa: supervisor e equipe veem todos; filial, os dos seus veículos e os que ela mesma fez.
drop policy if exists sos_reportes_ler on public.sos_reportes;
create policy sos_reportes_ler on public.sos_reportes for select to authenticated using (
  (select public.sos_perfil()) in ('supervisor','equipe','financeiro') or usuario_id = (select public.sos_eu_id())
  or exists (select 1 from public.sos_veiculos v where v.id = veiculo_id and v.filial_id = (select public.sos_minha_filial())));
drop policy if exists sos_reportes_gravar on public.sos_reportes;
create policy sos_reportes_gravar on public.sos_reportes for insert to authenticated
  with check ((select public.sos_membro()) and usuario_id = (select public.sos_eu_id()));

-- Anexos
drop policy if exists sos_anexos_ler on public.sos_anexos;
create policy sos_anexos_ler on public.sos_anexos for select to authenticated using (
  (chamado_id is not null and public.sos_ve_chamado_id(chamado_id))
  or (reporte_id is not null and exists (select 1 from public.sos_reportes r where r.id = reporte_id)));
drop policy if exists sos_anexos_gravar on public.sos_anexos;
create policy sos_anexos_gravar on public.sos_anexos for insert to authenticated with check (
  (select public.sos_membro()) and (chamado_id is null or public.sos_ve_chamado_id(chamado_id)));

-- Custos: lê quem vê o chamado; lança o supervisor ou o responsável; corrige/exclui só o supervisor.
drop policy if exists sos_custos_ler on public.sos_custos;
create policy sos_custos_ler on public.sos_custos for select to authenticated using (public.sos_ve_chamado_id(chamado_id));
drop policy if exists sos_custos_lancar on public.sos_custos;
create policy sos_custos_lancar on public.sos_custos for insert to authenticated with check (public.sos_atualiza_chamado_id(chamado_id));
drop policy if exists sos_custos_sup on public.sos_custos;
create policy sos_custos_sup on public.sos_custos for update to authenticated using ((select public.sos_supervisor())) with check ((select public.sos_supervisor()));
drop policy if exists sos_custos_excluir on public.sos_custos;
create policy sos_custos_excluir on public.sos_custos for delete to authenticated using ((select public.sos_supervisor()));

-- Posições: lê quem vê o chamado; o celular da equipe grava a posição dos seus chamados.
-- Rastreadores (GPS) gravam pela Edge Function sos-gps com a chave de serviço.
drop policy if exists sos_posicoes_ler on public.sos_posicoes;
create policy sos_posicoes_ler on public.sos_posicoes for select to authenticated using ((chamado_id is null and (select public.sos_perfil()) in ('supervisor','equipe')) or public.sos_ve_chamado_id(chamado_id));
drop policy if exists sos_posicoes_gravar on public.sos_posicoes;
create policy sos_posicoes_gravar on public.sos_posicoes for insert to authenticated
  with check (fonte in ('celular','manual') and chamado_id is not null and public.sos_atualiza_chamado_id(chamado_id));

-- Notificações e auditoria: só o supervisor lê; só os gatilhos gravam.
drop policy if exists sos_notificacoes_ler on public.sos_notificacoes;
create policy sos_notificacoes_ler on public.sos_notificacoes for select to authenticated using ((select public.sos_supervisor()));
drop policy if exists sos_auditoria_ler on public.sos_auditoria;
create policy sos_auditoria_ler on public.sos_auditoria for select to authenticated using ((select public.sos_supervisor()));

-- ── Cadastros iniciais (referência; nada de dados fictícios) ────────────────
insert into public.sos_tipos_veiculo (id, nome, desenho) values
  ('tv-van','Van','van'), ('tv-caminhao','Caminhão','caminhao'), ('tv-cavalo','Cavalo mecânico','cavalo'), ('tv-carreta','Carreta','carreta'),
  ('tv-guincho','Guincho','guincho'), ('tv-prancha','Prancha','prancha'), ('tv-leve','Veículo leve','leve'), ('tv-onibus','Ônibus','onibus')
on conflict do nothing;
insert into public.sos_tipos_ocorrencia (id, nome) values
  ('to-1','Socorro mecânico'), ('to-2','Socorro elétrico'), ('to-3','Pneu/borracharia'), ('to-4','Guincho'), ('to-5','Outros')
on conflict do nothing;
insert into public.sos_categorias_despesa (id, nome) values
  ('cd-1','Peças'), ('cd-2','Mão de obra'), ('cd-3','Guincho'), ('cd-4','Deslocamento'), ('cd-5','Terceiros'), ('cd-6','Outros')
on conflict do nothing;

-- ── Tempo real ──────────────────────────────────────────────────────────────
do $$ declare t text; begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['sos_chamados','sos_atualizacoes','sos_posicoes','sos_custos','sos_reportes'] loop
      begin execute format('alter publication supabase_realtime add table public.%I', t);
      exception when duplicate_object then null; end;
    end loop;
  end if;
end $$;

-- Primeiro supervisor (troque nome e e-mail; o e-mail precisa ter conta no Auth do Supabase):
-- insert into public.sos_usuarios (nome, email, perfil, cor) values ('Nome do Supervisor', 'supervisor@empresa.com.br', 'supervisor', '#0f766e');
