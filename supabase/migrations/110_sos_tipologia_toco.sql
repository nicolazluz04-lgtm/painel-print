-- Tipologia Toco (caminhão rígido de 2 eixos) separada do Truck (3 eixos), para a figura do card e da abertura de O.S.
alter table public.sos_tipos_veiculo drop constraint if exists sos_tipos_veiculo_desenho_check;
alter table public.sos_tipos_veiculo add constraint sos_tipos_veiculo_desenho_check
  check (desenho in ('van','toco','caminhao','cavalo','carreta','guincho','prancha','leve','onibus'));
insert into public.sos_tipos_veiculo (id, nome, desenho) values ('tv-toco', 'Toco', 'toco') on conflict (id) do nothing;
update public.sos_tipos_veiculo set nome = 'Truck' where id = 'tv-caminhao' and nome = 'Caminhão';
