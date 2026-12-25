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
| Supervisor | tudo | tudo: editar e **excluir**, definir usuários, perfis e senhas |
| Administrador (`adm`) | tudo | o mesmo que o supervisor |
| Atendente técnico | tudo | editar tudo (chamados de qualquer atendente, linha do tempo, custos, cadastros, configurações); **não exclui** nem define acessos — pode **pedir a exclusão** de uma O.S. ou de um cadastro |
| Gerente | dashboard, atendimento, mapa, chamados e Modo TV | **só acompanha**: nenhum botão de alteração (nem report, observação ou abertura de O.S.) |
| Filial | chamados e veículos da própria filial | abrir chamado da própria filial, observação administrativa, report no card |

Excluir é só do supervisor e do administrador. O atendente pede em **Solicitar exclusão** (na O.S. ou no cadastro, com motivo); o pedido aparece em **Pedidos de exclusão** (com selo no menu), onde o gestor **aprova** (exclui de vez) ou **recusa** (com motivo, que quem pediu vê). O gestor também pode **Excluir O.S.** direto, sempre com motivo.
A exclusão de uma O.S. (função `sos_excluir_chamado`) apaga a O.S., a linha do tempo, anexos, custos, posições e notificações dela, mantém os reportes da placa sem o vínculo e grava na auditoria uma cópia completa (com a linha do tempo) e o motivo. Fora disso, linha do tempo, auditoria e reportes continuam imutáveis.
A regra está em `sos-app/src/domain/permissoes.ts` (tela) e nas políticas RLS de `101_sos_schema.sql`, `103_sos_financeiro.sql`, `108_sos_permissoes_gerais.sql` e `112_sos_gerente_exclusao.sql` (banco).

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

## Cards: status passo a passo, Report e liberação

O painel é só de acompanhamento: não há tela Financeiro, passo Pagamento nem perfil Analista financeiro (removidos em dezembro/2026).
As tabelas `sos_pagamentos` e as migrações 103/107 continuam no banco, sem uso pela tela.

- **Status no card (5 passos com horário)**: Aberto → Despachada → No local → Em reparo → Liberado. Cada botão grava uma etapa na linha do tempo
  (Despachada = "Deslocamento iniciado", No local = "Chegada ao local", Em reparo = "Execução do serviço", Liberado = "Veículo liberado"),
  com o nome de quem clicou; o horário de cada passo aparece no próprio botão e na barra da página do chamado.
- **Cronômetro de prazo por etapa** (`domain/campo.ts`): despacho 15 min, deslocamento 90 min, no local até o reparo 30 min, reparo 180 min
  (editáveis em Configurações → Prazo por etapa, guardados no `metas` jsonb). Verde até 80%, amarelo até 100%, vermelho estourado.
- **Aguardando peça/terceiro**: botão "⏸ Peça" no card; pausa o cronômetro do reparo, registra uma justificativa até a previsão
  (o chamado não fica crítico por falta de atualização) e aparece em "Compras / Almoxarifado" no Atendimento. "▶ Peça chegou" retoma.
- **Evidências**: fotos do ANTES (ao ir para Em reparo) e do DEPOIS (ao liberar), e a **confirmação do motorista** ao liberar
  (assinatura com o dedo, anexada como `assinatura-motorista.png`, ou "confirmou por telefone"). Tudo é anexo da linha do tempo; sem colunas novas.
- **Status para WhatsApp**: monta a mensagem (placa, local, responsável, previsão, status) para copiar ou abrir no wa.me. Nada é enviado sozinho.
- **Kit sugerido**: pelo sintoma (elétrica, ar/freio, arrefecimento, pneu, motor, transmissão, suspensão) na abertura da O.S. e no chamado.
- **Abertura**: botão "🚨 Novo socorro rápido" no Atendimento; ao digitar a placa aparecem os últimos atendimentos dela.
  Motor do veículo não aparece: nem a Sascar nem o cadastro têm esse dado.
- **Liberado exige a forma de pagamento do prestador**: **Faturado** (prazo em dias) ou **PIX** (tipo da chave, chave e valor).
  Sem isso o veículo não é liberado (no card, na mudança de etapa da página do chamado e na camada de dados: `domain/liberacao.ts`).
  A forma de pagamento fica escrita no registro da liberação na linha do tempo ("Forma de pagamento: PIX (CNPJ: …) · R$ …").
- **Report**: botão em cada card; o texto fica no histórico da placa com nome, data e hora de quem escreveu. Não pode ser apagado.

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

## Tipologia na abertura de O.S.

Cinco figuras em destaque, nesta ordem: **Van, Toco (2 eixos), Truck (3 eixos), Carreta e Cavalo** (outros tipos no seletor ao lado).
A figura é marcada sozinha: cadastro da placa → último chamado da placa → O.S. do painel antigo → modelo
(ex.: "Atego 1719" ou "13.190" → Toco; "24.280", "6x2" → Truck; "Actros", "FH", "A4X2", "Tractor" → Cavalo; `domain/tipologia.ts`).
O Toco precisa da migração `110_sos_tipologia_toco.sql` no banco.

KM e modelo automáticos: ao digitar a placa, a função `sos-sascar-veiculo` devolve o KM do odômetro da Sascar (última posição,
atualizada a cada ~2 min) e o modelo/marca do cadastro, do último chamado ou da O.S. do painel antigo (a conta da Sascar não informa modelo).

## Dashboard (só indicadores) e aba Atendimento

O **Dashboard** mostra só números; os cards ficam na aba **Atendimento** (fila por gravidade + mapa ao lado).
Clicar num número do Dashboard abre o Atendimento já filtrado.

- **Agora** (tempo real): veículos parados, críticos, sem responsável, carregados parados, disponibilidade agora.
- **Indicadores do período com meta e farol** (verde na meta, amarelo até 25% ou 5 pontos fora, vermelho além):
  tempo de resposta (abertura → equipe acionada/responsável, meta 15 min), tempo até o atendimento no local (meta 2 h),
  tempo até liberar/MTTR (meta 6 h), liberados no prazo/SLA (meta 85%), disponibilidade da frota (meta 98%),
  reincidência em 30 dias (meta ≤ 10%), índice de falha (por 100 veículos, tendência) e chamados que ficaram críticos (meta ≤ 5%).
  Cada um compara com o período anterior. Metas editáveis em Configurações (`sos_config.metas`, migração 111).
- **Sugestões automáticas** (`lib/kpis.ts`): críticos para cobrar, chamados sem responsável (botão que atribui ao atendente
  com menos chamados em andamento), carregados parados, MTTR acima da meta com a etapa gargalo, resposta lenta,
  placas com 3+ chamados em 30 dias (preventiva), filial com disponibilidade abaixo da meta, atendente sobrecarregado e ocorrência em alta.
- **Distribuição automática** (Configurações → Automação, `sos_config.distribuicao_automatica`): O.S. aberta sem responsável
  vai sozinha para o atendente com menos chamados em andamento (registrado como atribuição na linha do tempo).

## Troca de abas e comunicação entre as abas

- A tela nova entra com um efeito curto (0,3 s) e uma linha verde que varre o topo; respeita "reduzir movimento" do sistema.
- Selo **Ao vivo** no topo: conectado ao banco em tempo real (ou, na demonstração, às outras abas) e quantas abas do painel estão abertas
  neste navegador (`lib/canal.ts`, BroadcastChannel). Pulsa quando chega uma mudança de fora.
- Mudança feita em outra aba ou por outra pessoa chega sozinha: aviso "Carlos: DEM-2C12 → Deslocamento iniciado" e o card pisca por alguns segundos.
- Tema trocado numa aba vale para as outras.


## Modo TV e equipe

- **Modo TV** (`#/tv`, botão "📺 Modo TV" no topo): sem menu, letras grandes, troca de quadro a cada 20 s
  (Agora, Fila por etapa, Equipe, Indicadores das últimas 24 h, Mapa). Setas trocam, espaço pausa, Esc volta ao Atendimento.
- **Equipe agora** (Atendimento): cada atendente como Disponível, Em deslocamento, Em atendimento ou Aguardando peça, com a placa e o local
  do chamado atual. Calculado das etapas dos chamados; não usa GPS do celular.

## Recorrência, mensagens por etapa e relatório de fechamento

- **Recorrência** (`domain/recorrencia.ts`): para cada placa o painel olha os chamados de 30 e 90 dias. Marca **alta** quando o carro voltou até 7 dias depois de liberado (possível retrabalho), teve 3+ chamados em 30 dias ou repetiu o mesmo defeito 3+ vezes; **média** com 2 chamados em 30 dias ou o mesmo defeito 2 vezes. Aparece no card (🔁), na abertura da O.S., no chamado (com "O que fazer") e em Sugestões automáticas.
- **Mensagens por etapa** (`domain/mensagens.ts`): cada mudança (aberto, responsável, a caminho, mecânico chegou, diagnóstico, reparo, aguardando peça, liberado, encerrado, cancelado) gera um texto pronto. Ficam na aba "Mensagens por etapa" das Sugestões (últimas 24 h) e no botão 📋 Mensagem de cada item da linha do tempo. Nada é enviado sozinho: copiar ou abrir o WhatsApp.
- **Relatório de fechamento** (supervisor e administrador): período (atalhos Hoje, 7 dias, Este mês, Mês passado), filial, atendente, ocorrência e placa. Mostra totais, tempo por trecho contra o prazo, tabelas por filial/atendente/ocorrência, carros recorrentes e a lista de chamados, com **sugestões do que fazer** calculadas por regras sobre os dados (`lib/fechamento.ts`, nada sai do sistema). Botões Copiar resumo e Imprimir/PDF.

## Primeiro acesso e troca obrigatória de senha

- Os acessos usam o e-mail da empresa (`nome@transprint.com.br`) cadastrado em Cadastros › Usuários; o login aceita o e-mail ou o usuário.
- Toda senha definida pelo supervisor/administrador (inclusive a senha inicial padrão) é **provisória**: a função `sos-usuarios` marca a conta com `trocar_senha` e, no próximo acesso, o sistema só abre depois que a pessoa cria a própria senha (mín. 8 caracteres, letras e números, diferente da inicial).
