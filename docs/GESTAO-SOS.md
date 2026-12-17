# Sistema de Gestão SOS

Sistema web para controlar os atendimentos de socorro mecânico e operacional da frota: chamados, cards por atendente,
mapa operacional, linha do tempo, alertas de tempo sem andamento, reportes por placa, cadastros, custos, relatórios e
preparo para WhatsApp e GPS. É **independente do painel antigo** (Control Tower SOS): tabelas, funções e site próprios.

- Endereço (depois de publicado): `https://painel-print.vercel.app/sos/`
- Código: `sos-app/` (React + TypeScript + Vite) → gera `sos/` (site publicado)
- Banco: `supabase/migrations/101_sos_schema.sql`, `102_sos_storage_cron.sql`, `103_sos_financeiro.sql`, `104_sos_login_usuario.sql`, `105_sos_abertura_os.sql`, `106_sos_defeito_os.sql`, `107_sos_pagamento_passo.sql`, `108_sos_permissoes_gerais.sql` e `109_sos_endurecer.sql`
- Funções: `supabase/functions/sos-usuarios`, `sos-whatsapp`, `sos-gps` (+ `_sos/http.ts`)

## Arquitetura e decisões

```
Navegador (computador ou celular)
  └─ sos/ (React, publicado como arquivos estáticos na Vercel e no GitHub Pages)
       ├─ MODO DEMONSTRAÇÃO: dados fictícios só no navegador (localStorage + IndexedDB)
       └─ Supabase (PostgreSQL)  ← persistência real
            ├─ Auth: login individual (e-mail e senha)
            ├─ sos_* : tabelas relacionais, RLS por perfil, gatilhos de regra e auditoria
            ├─ Storage: bucket privado sos-anexos (fotos, vídeos, documentos; links de 10 min)
            ├─ Realtime: chamados, linha do tempo, posições, custos e reportes atualizam sozinhos
            ├─ pg_cron: sos_verificar_alertas() a cada 5 min (críticos / sem atualização)
            └─ Edge Functions: sos-usuarios (acessos) · sos-whatsapp (envio) · sos-gps (rastreadores)
```

| Decisão | Por quê |
|---|---|
| **React + Vite (SPA estática)** em vez de Next.js | O site já é publicado como arquivos estáticos (Vercel e GitHub Pages). Uma SPA não precisa de servidor Node e todo o acesso a dados passa pelo Supabase, que já faz login, RLS e tempo real. |
| **Supabase/PostgreSQL relacional** (não o `kv` do painel antigo) | Chamados, linha do tempo, custos e reportes têm relações e regras que o banco precisa garantir: número automático, histórico que só acrescenta, auditoria e permissões. |
| **Regras no banco** (gatilhos) e repetidas na tela | A tela não decide se uma atualização zera o relógio, qual é o número do chamado ou quem pode gravar: o banco decide. A mesma regra em `src/domain/` serve para avisar antes e para o modo demonstração. |
| **Modo demonstração separado** | Permite conhecer e treinar sem tocar em dados reais. Tudo é marcado como fictício (faixa amarela, placas `DEM…`, posições "FICTÍCIA"). Nenhuma mensagem é enviada. |
| **Leaflet + OpenStreetMap (estilo CARTO)** | Sem chave de API nem custo por carregamento. Trocar por Google Maps ou Mapbox fica restrito a `MapaOperacional.tsx`. |
| **exceljs e jsPDF carregados sob demanda** | Só baixam quando alguém exporta. |

## Perfis

| Perfil | Vê | Pode |
|---|---|---|
| Supervisor | tudo | tudo: editar e **excluir**, definir usuários, perfis e senhas, confirmar pagamentos |
| Administrador (`adm`) | tudo | o mesmo que o supervisor |
| Atendente técnico | tudo | editar tudo (chamados de qualquer atendente, linha do tempo, custos, cadastros, configurações, pedir pagamento); **não exclui** nem define acessos |
| Analista financeiro | tudo | editar tudo e confirmar/recusar pagamentos (comprovante + NF); **não exclui** nem define acessos |
| Filial | chamados e veículos da própria filial | abrir chamado da própria filial, observação administrativa, report no card |

Excluir é só do supervisor e do administrador. Linha do tempo, auditoria, reportes e chamados nunca são apagados por ninguém (o chamado é cancelado pela linha do tempo).
A regra está em `sos-app/src/domain/permissoes.ts` (tela) e nas políticas RLS de `101_sos_schema.sql`, `103_sos_financeiro.sql` e `108_sos_permissoes_gerais.sql` (banco).

## Acesso: um usuário para cada pessoa

- Cada pessoa entra com o **próprio usuário e senha** (ex.: `ana.souza`). O usuário é único, em minúsculas, sem espaço nem acento.
- O supervisor cadastra a pessoa em **Cadastros › Usuários** e, ao abrir o cadastro, define ou troca a senha (**Definir senha**). Ninguém vê a senha de ninguém.
- No Supabase Auth a conta fica com o e-mail técnico `<usuário>@usuarios.gestao-sos.local`, que nunca recebe mensagens; o e-mail real é opcional, só para contato. Contas antigas por e-mail continuam entrando.
- A Edge Function `sos-usuarios` cria/atualiza a conta (só o supervisor, conferido no banco). Regras e testes: `104_sos_login_usuario.sql` e `supabase/testes/sos_teste_login.sql`.
- Na demonstração, os usuários de exemplo (`ana`, `carlos`, `marcos`, `joao`, `filial-sp`…) entram com a senha inicial `sos12345`; senhas trocadas ficam só naquele navegador.

## Abertura de O.S.

A janela "Nova Ordem de Serviço" segue o formato do painel antigo (Control Tower SOS):
- **Carregado / Vazio** em destaque no topo. Sem essa escolha, o botão "Criar O.S." fica desligado.
- **Placa (SASCAR):** mostra a lista das placas da frota. O **KM atual** fica **travado** quando vem do odômetro; sem leitura, pode ser digitado.
- **Matriz de Defeitos** (`src/domain/matriz-defeitos.json`, a mesma do painel antigo): Origem → Grupo → Sistema → Item → Falha → complemento, com o código. O tipo de ocorrência é preenchido pelo grupo, e a pessoa pode trocar.
- **Modelo e Marca** (automáticos) e **Filial** (automática pelo cadastro da placa, entre as 14 fixas).
- Local, GPS e fotos ficam em "Mais detalhes".
- Migração `106_sos_defeito_os.sql`: colunas `marca`, `origem_os`, `grupo_defeito`, `sistema_defeito`, `item_defeito`, `falha_defeito`, `complemento_defeito` e `cod_defeito`.

Os cards também seguem o painel antigo: OS e selo no topo, o desenho do veículo ao lado da placa e da carga, e o tempo sem atualização em destaque. As cores são as do painel antigo, nos temas dia e noite. O contorno continua com a cor do atendente.

- O botão **+ Abrir O.S.** (barra do topo) abre uma janela, sem sair da tela atual.
- **Filiais fixas:** as 14 filiais da Print (Belém, Brasília, Campo Grande, Curitiba, Distrito Federal, Feira de Santana, Manaus, Porto Velho, Recife, Salvador, São Paulo, Serra ES, Uberaba, Vitória da Conquista) aparecem como botões. A lista fica em `sos-app/src/domain/filiais.ts`, e a migração 105 as cria no banco. Um usuário de filial só pode escolher a própria.
- **Carregado / Vazio:** é obrigatório. O banco também recusa um chamado sem essa informação (trigger `sos_chamado_carga`). O dado aparece no card e no detalhe.
- **Placa → Sascar:** ao digitar uma placa válida, a janela consulta a Edge Function `sos-sascar-veiculo`.
  - Ela busca o **modelo** em `obterVeiculosJson`/`obterVeiculos` e guarda a lista por 24 h em `sos_sascar_frota`.
  - Ela busca o **KM** (odômetro da última posição) em `obterPacotePosicaoHistorico`, nas últimas 48 h.
  - Ela **não** usa `obterPacotePosicoesJSONComPlaca`: essa fila é consumida pelo painel antigo.
  - As credenciais ficam só no Vault (`sascar_user` / `sascar_password`, lidas por `sascar_creds()`).
  - O que a pessoa digitar no Modelo ou no KM não é sobrescrito.
  - Na demonstração, os dados vêm do cadastro fictício, e a tela avisa isso.
- Pendente de confirmar com a API real: os nomes dos campos de modelo na resposta da Sascar. O código aceita as variações mais comuns (`modelo`, `descricaoModelo`, `marca`…), e os testes estão em `src/lib/sascar-ws.test.ts`.

## Visual

- Logomarca da Print no menu, na tela de entrada e no ícone da aba (`sos-app/public/logo-print.png`, o mesmo arquivo do painel atual).
- Menu lateral em **gaveta**: o botão **Menu** recolhe e abre (a escolha fica guardada no navegador).
- Tema **Dia / Noite / Automático** (automático: dia das 6h às 18h, noite fora disso). No tema noite o mapa também escurece.

## Dashboard

De cima para baixo: **indicadores de gestão** (período 7/30/90 dias e filial), **rankings**, **operação agora** (contadores, filtros e cards) e o **mapa operacional no fim**.
Cálculos em `sos-app/src/lib/indicadores.ts`:
- Disponibilidade da frota agora = veículos sem chamado em andamento ÷ frota ativa.
- Disponibilidade no período = 1 − horas paradas (abertura até liberação) ÷ (frota × horas do período); também por filial e por placa.
- Equipe disponível = consultores sem atendimento em andamento.
- Índice de falha = chamados no período por 100 veículos.
- Repetibilidade de falha = chamados cuja placa teve outro chamado nos 30 dias anteriores ÷ chamados do período.
- Rankings: carros com mais quebras (↻ = repetição), filiais e problemas mais recorrentes, consultores que mais atuam (com atendimentos em andamento e tempo médio até liberar).

## Cards: status passo a passo, Report e pagamento

- **Status no card**: Aberto → Aguardando prestador → Em serviço → **Pagamento** → Liberado. Cada botão grava uma etapa na linha do tempo
  (Aguardando prestador = "Deslocamento iniciado", Em serviço = "Execução do serviço", Liberado = "Veículo liberado"), com o nome de quem clicou.
  Só quem pode atualizar o chamado (supervisor ou o atendente responsável) clica; os demais só veem.
- **Report**: botão em cada card; o texto fica no histórico da placa com nome, data e hora de quem escreveu. Não pode ser apagado.
- **Pagamento** (passo amarelo, antes de Liberado): abre a janela "Enviar para pagamento". O time escolhe
  **Faturado** (informa os dias faturado; o vencimento é calculado; o valor pode ficar para o financeiro preencher com a NF) ou
  **PIX** (prestador, tipo e chave PIX e valor obrigatórios). Pedido de compras é opcional. No OK a solicitação sobe para o Financeiro
  e entra na linha do tempo do chamado.

## Financeiro

Aba para o supervisor e o analista financeiro: cada solicitação mostra os dados do carro e da O.S. (placa, desenho, tipo, filial, km,
motorista, ocorrência, liberação, atendente) e do prestador (documento, PIX com botão copiar, faturado ou não, NF, pedido de compras).
Ações: **Confirmar pagamento**, que exige anexar o **comprovante de pagamento** e a **nota fiscal** (sem os dois fica pendente;
se o pedido veio faturado sem valor, o analista informa o valor da NF), e Recusar (motivo obrigatório). Ao confirmar, o valor vira custo
do chamado e entra nos relatórios. O banco garante a regra (`107_sos_pagamento_passo.sql`: pago só com os dois documentos anexados).
Pago e recusado são finais; os dados da solicitação não podem ser alterados nem apagados (gatilhos em `103_sos_financeiro.sql`), e tudo vai para a auditoria.
A equipe acompanha na mesma aba o status das solicitações dos seus chamados.

## Regras de alerta (item 9)

- Dois relógios: **tempo total** (abertura → liberação) e **tempo sem atualização operacional válida**.
- Zeram o relógio: mudança de etapa, andamento do serviço e a primeira atribuição de responsável (que muda o status).
- **Não** zeram: observação administrativa, troca de responsável, correção.
- Justificativa de espera (ex.: aguardando peça): suspende o relógio até o prazo informado, limitado ao máximo
  configurado; vencido o prazo, o relógio volta a contar do fim da espera. Pode ser desligada nas Configurações.
- Níveis: Normal < Atenção (30 min) < Alerta (60 min) < Crítico (120 min) — editáveis pelo supervisor.
- O alerta continua no card até uma atualização válida ou justificativa; liberado/encerrado sai do monitoramento.

## Cores dos atendentes × alertas

- **Contorno inteiro do card** e **marcador no mapa** = cor do atendente (cadastro de usuários; o sistema recusa cor repetida
  entre atendentes ativos). Trocar o responsável muda o contorno na hora.
- **Alerta** = selo retangular preenchido no topo do card (e losango no marcador) + faixa listrada no rodapé quando o
  veículo está parado (Alerta/Crítico). Nunca usa o contorno.

## Integrações

### WhatsApp Business (item 13)
Os eventos (novo chamado, responsável atribuído, mudança de status, crítico, sem atualização, liberado) viram linhas em
`sos_notificacoes`. Enquanto a integração não estiver ativa, o status é **"não enviada · integração não configurada"**.
Para enviar de verdade:
1. Conta no WhatsApp Business Platform (Meta), número verificado e token permanente.
2. `supabase secrets set WHATSAPP_TOKEN=... WHATSAPP_PHONE_ID=... SOS_CRON_TOKEN=<segredo longo>` (e, se for usar modelo aprovado, `WHATSAPP_TEMPLATE=nome`).
3. `supabase functions deploy sos-whatsapp --no-verify-jwt`
4. Agendar no banco (SQL Editor), guardando o token no Vault:
   ```sql
   select vault.create_secret('<mesmo SOS_CRON_TOKEN>', 'sos_cron_token');
   select cron.schedule('sos-whatsapp', '* * * * *', $$
     select net.http_post(url := 'https://<projeto>.supabase.co/functions/v1/sos-whatsapp',
       headers := jsonb_build_object('x-cron-token', (select decrypted_secret from vault.decrypted_secrets where name = 'sos_cron_token')))
   $$);
   ```
5. Em Configurações: ativar a integração e informar os números de destino.

### GPS / rastreadores (item 5)
- Hoje: local informado na abertura (com botão "usar a localização deste aparelho") e **"Enviar minha localização"** no
  celular da equipe SOS (grava em `sos_posicoes`, fonte "celular").
- Rastreadores: `supabase secrets set SOS_GPS_TOKEN=<segredo>` e `supabase functions deploy sos-gps --no-verify-jwt`.
  A plataforma do rastreador envia `POST /functions/v1/sos-gps` com `x-gps-token` e
  `{ "placa": "ABC1D23", "lat": -23.5, "lng": -46.6, "data": "2026-12-16T15:00:00Z" }` (ou `{ "posicoes": [...] }`).
  A posição é ligada ao chamado em aberto da placa. Depois, marque "Rastreadores integrados" em Configurações.
- Cada posição mostra a fonte; posições de demonstração aparecem como **FICTÍCIA**.

## Colocar no ar com dados reais

1. Aplicar `supabase/migrations/101_sos_schema.sql`, `102_sos_storage_cron.sql`, `103_sos_financeiro.sql`, `104_sos_login_usuario.sql`, `105_sos_abertura_os.sql`, `106_sos_defeito_os.sql`, `107_sos_pagamento_passo.sql`, `108_sos_permissoes_gerais.sql` e `109_sos_endurecer.sql` no projeto Supabase.
2. Criar o primeiro supervisor: linha em `sos_usuarios` com `login` e `perfil = 'supervisor'` e, no Auth, a conta `<login>@usuarios.gestao-sos.local` com a senha dele (depois disso, ele mesmo cria as senhas dos outros na tela).
3. `supabase functions deploy sos-usuarios` (para o supervisor criar os acessos pela tela de Usuários) e `supabase functions deploy sos-sascar-veiculo` (consulta da placa). Os segredos `sascar_user` e `sascar_password` precisam existir no Vault.
4. Preencher `sos-app/public/config.js` com a URL e a chave **publishable** do projeto e gerar o site (`npm run build`).
5. Cadastrar filiais, atendentes (com cores), motoristas, veículos, marcas e modelos.

## Desenvolvimento e testes

```bash
cd sos-app && npm install
npm run dev            # servidor local
npm test               # regras de alerta, linha do tempo, permissões, relatórios (vitest)
npm run build          # verifica os tipos e gera ../sos
python3 -m http.server 5180 --directory ../sos &   # e então:
URL=http://localhost:5180/ node testes/e2e.mjs      # navegação, filtros, cadastros, alertas e perfis no navegador
```
Banco: `PGHOST=<socket> PGPORT=<porta> bash supabase/testes/rodar.sh` testa as migrações num PostgreSQL local descartável
(permissões por perfil, histórico imutável, relógio de inatividade, notificações).
