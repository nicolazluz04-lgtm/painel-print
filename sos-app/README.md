# Gestão SOS — código-fonte

React + TypeScript + Vite. Gera o site em `../sos/`. Documentação completa: [docs/GESTAO-SOS.md](../docs/GESTAO-SOS.md).

```
src/domain/     regras puras: tipos, alertas (tempo sem andamento), linha do tempo, permissões por perfil
src/data/       camada de dados: demo.ts (modo demonstração) · supabase.ts (banco real) · store.tsx (estado e ações)
src/lib/        visão dos chamados (cores, alertas, posição), relatórios, exportação Excel/PDF, rotas, GPS do aparelho
src/components/ cards compactos, mapa (Leaflet), desenhos técnicos dos veículos, filtros, modal de atualização
src/pages/      telas: dashboard, mapa, chamados, atendimento, reportar, frota, cadastros, relatórios, notificações, auditoria, configurações
testes/e2e.mjs  teste no navegador (Playwright)
public/config.js endereço e chave publishable do Supabase (em branco = só modo demonstração)
```
