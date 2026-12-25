#!/usr/bin/env bash
# Testa as migrações da Gestão SOS num PostgreSQL local descartável (não toca no Supabase).
# A migração roda duas vezes de propósito, para conferir que é idempotente.
# Uso: PGHOST=/caminho/do/socket PGPORT=5499 bash supabase/testes/rodar.sh
set -e; cd "$(dirname "$0")"
psql -U postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists sos_teste" -c "create database sos_teste"
for f in stub_supabase.sql ../migrations/101_sos_schema.sql ../migrations/101_sos_schema.sql ../migrations/103_sos_financeiro.sql ../migrations/103_sos_financeiro.sql ../migrations/104_sos_login_usuario.sql ../migrations/104_sos_login_usuario.sql ../migrations/105_sos_abertura_os.sql ../migrations/105_sos_abertura_os.sql ../migrations/106_sos_defeito_os.sql ../migrations/106_sos_defeito_os.sql ../migrations/107_sos_pagamento_passo.sql ../migrations/107_sos_pagamento_passo.sql ../migrations/108_sos_permissoes_gerais.sql ../migrations/108_sos_permissoes_gerais.sql ../migrations/109_sos_endurecer.sql ../migrations/109_sos_endurecer.sql ../migrations/110_sos_tipologia_toco.sql ../migrations/110_sos_tipologia_toco.sql ../migrations/111_sos_metas_automacao.sql ../migrations/111_sos_metas_automacao.sql ../migrations/112_sos_gerente_exclusao.sql ../migrations/112_sos_gerente_exclusao.sql sos_teste.sql sos_teste_financeiro.sql sos_teste_login.sql sos_teste_abertura.sql sos_teste_gerente.sql; do
  st=0; out=$(PGOPTIONS='-c client_min_messages=warning' psql -U postgres -d sos_teste -v ON_ERROR_STOP=1 -q -X -t -f "$f" 2>&1) || st=$?
  printf '%s\n' "$out" | grep -v '^\s*$' || true
  [ "$st" = 0 ] || { echo "FALHOU em $f"; exit 1; }
done
