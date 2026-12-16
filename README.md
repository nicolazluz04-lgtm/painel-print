# Control Tower SOS — Print

> **Novo: Sistema de Gestão SOS** em `sos-app/` (código) e `sos/` (site, endereço `/sos/`), independente deste painel:
> chamados, cards coloridos por atendente, mapa operacional, linha do tempo, alertas, cadastros, custos e relatórios.
> Veja [docs/GESTAO-SOS.md](docs/GESTAO-SOS.md).

Central de socorro mecânico da Print ("Entregando soluções"): ordens de serviço, prestadores, bases, controle de peças, cancelamentos, frota Sascar e mapas.

- **Site:** https://painel-print.vercel.app (principal) · espelho no GitHub Pages: https://nicolazluz04-lgtm.github.io/painel-print/
- **Banco, login e funções:** Supabase (projeto `painel-print`, região São Paulo)
- **Versão atual:** veja [CHANGELOG.md](CHANGELOG.md)

## Estrutura do repositório

```
index.html, config.js,          ← site publicado (Vercel e GitHub Pages servem a raiz da branch main)
vercel.json                       cabeçalhos de segurança do site na Vercel
claude-shim.js, .nojekyll,
modelo_cadastro_prestadores.xlsx
fonte/                          ← código-fonte do painel (React/TSX)
  app/page.tsx                    telas e abas
  components/                     mapas, peças, cancelamentos, configurações, exportação…
  backend.js                      regras do painel (O.S., prestadores, relatórios) sobre o banco
  importar.js                     leitura e validação das planilhas de prestadores e de O.S.
  exportar.js                     Excel (O.S., prestadores, relatório analítico) e PDF gerencial
  lib/api.ts, lib/papeis.ts       chamada única às rotas (com aviso de falha) e mapa de papéis
  testes/                         teste de layout (Playwright) e testes da importação (node --test)
  sascar.js / brmap.js            status da frota e camadas do mapa
  template.html + build.sh        montagem do index.html
supabase/
  migrations/                     estrutura do banco, permissões por papel, agendamento da frota
  functions/sascar-sync/          busca a frota na Sascar a cada 2 min (pg_cron)
  functions/admin-users/          gestão de usuários (só administradores)
  functions/ai-insights/          IA opcional (desligada; só membros ativos)
  functions/_shared/              CORS restrito aos endereços do painel e consulta de papel no banco
docs/
  ARQUITETURA.md                  como as peças se ligam
  AUDITORIA-2026-11-13.md         última auditoria
```

## Como alterar o painel

1. Edite os arquivos em `fonte/`.
2. Monte o site:
   ```bash
   cd fonte && npm install && npm run build
   ```
   Isso regenera o `index.html` na raiz.
3. Rode os testes da importação: `node --test fonte/testes/importar.test.mjs` (sem banco e sem rede).
4. Faça commit e push na branch `main`. A Vercel (endereço principal) e o GitHub Pages (espelho) publicam sozinhos em 1–2 minutos.
5. Para lançar uma versão: atualize o `CHANGELOG.md`, suba a versão em `fonte/package.json` e acrescente a linha `vX.Y.Z <commit>` em `.github/versoes.txt`. Depois do push, o GitHub Actions cria a tag e a release sozinho.

`claude-shim.js` (login e ligação com o Supabase) e `config.js` (endereço e chave **pública** do Supabase) ficam na raiz e são editados diretamente.

## Segurança

- Nenhuma senha, chave secreta ou dado pessoal neste repositório. A chave em `config.js` é a *publishable key*, pública por desenho; quem protege os dados são as regras do banco (RLS).
- Só usuários cadastrados e ativos (tabela `usuarios`) leem dados. Gerentes editam a operação (O.S., prestadores, peças, acionamentos); só administradores mexem em Bases, Configurações e Usuários, excluem O.S. e aprovam cancelamentos.
- Credenciais da Sascar e o segredo do agendador ficam no **Vault** do Supabase.
- Cadastros públicos estão desligados: novos usuários são criados por um administrador na tela **Usuários**.
