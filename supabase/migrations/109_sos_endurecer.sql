-- Gestão SOS · 109: ajustes de segurança apontados pelo verificador do Supabase. Idempotente.
-- Funções de gatilho não são chamadas pela API: tira o EXECUTE de anon/authenticated (os gatilhos continuam disparando).
do $$ declare f text; begin
  foreach f in array array['sos_anexo_documento()','sos_atualizacao_antes_inserir()','sos_atualizacao_depois_inserir()','sos_auditar()',
    'sos_auditar_config()','sos_chamado_antes_alterar()','sos_chamado_antes_inserir()','sos_chamado_depois_inserir()','sos_notificar_chamado()',
    'sos_pagamento_antes_alterar()','sos_pagamento_antes_inserir()','sos_bloquear_alteracao()','sos_chamado_exige_carga()','sos_usuario_login_padrao()']
  loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
alter function public.sos_bloquear_alteracao() set search_path = '';
alter function public.sos_dominio_login() set search_path = '';
