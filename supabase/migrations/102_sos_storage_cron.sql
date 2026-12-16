-- Gestão SOS: anexos (Storage) e verificação periódica de alertas (pg_cron). Idempotente.

-- Fotos, vídeos e documentos dos chamados e reportes: bucket privado, até 50 MB por arquivo.
insert into storage.buckets (id, name, public, file_size_limit)
values ('sos-anexos', 'sos-anexos', false, 52428800)
on conflict (id) do nothing;

drop policy if exists sos_anexos_enviar on storage.objects;
create policy sos_anexos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'sos-anexos' and (select public.sos_membro()));
drop policy if exists sos_anexos_baixar on storage.objects;
create policy sos_anexos_baixar on storage.objects for select to authenticated
  using (bucket_id = 'sos-anexos' and exists (select 1 from public.sos_anexos a where a.caminho = name));
-- (sem UPDATE/DELETE: anexos fazem parte do histórico)

-- Verificação de chamados críticos / sem atualização a cada 5 minutos.
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'sos-verificar-alertas';
select cron.schedule('sos-verificar-alertas', '*/5 * * * *', $$select public.sos_verificar_alertas()$$);
