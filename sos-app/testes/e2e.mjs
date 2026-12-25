// Teste de ponta a ponta no navegador (modo demonstração): navegação, filtros, cadastros, linha do tempo,
// regras de alerta e permissões por perfil. Uso: sirva a pasta ../sos (ex.: python3 -m http.server 5180)
// e rode: URL=http://localhost:5180/ SAIDA=/pasta/das/capturas node testes/e2e.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright"); // usa o Playwright instalado no sistema
import assert from "node:assert/strict";
import fs from "node:fs";

const URL = process.env.URL ?? "http://localhost:5180/";
const SAIDA = process.env.SAIDA ?? "";
if (SAIDA) fs.mkdirSync(SAIDA, { recursive: true });
const browser = await chromium.launch();
const erros = [];
let passos = 0;
const ok = (m) => { passos++; console.log("✓", m); };

async function novaPagina(opts = { viewport: { width: 1440, height: 900 } }) {
  const ctx = await browser.newContext({ ...opts, permissions: ["geolocation"], geolocation: { latitude: -22.91, longitude: -47.06 } });
  // O e2e roda sempre no modo demonstração, mesmo com o site apontando para o Supabase real.
  await ctx.route("**/config.js", (r) => r.fulfill({ contentType: "application/javascript", body: "window.SOS_CONFIG = { SUPABASE_URL: '', SUPABASE_ANON_KEY: '', PERMITIR_DEMO: true };" }));
  const p = await ctx.newPage();
  p.on("pageerror", (e) => erros.push(String(e)));
  p.on("console", (m) => { if (m.type() === "error" && !/tile|ERR_|Failed to load resource/i.test(m.text())) erros.push(m.text()); });
  return p;
}
async function foto(p, nome, cheia = false) { if (SAIDA) await p.screenshot({ path: `${SAIDA}/${nome}.png`, fullPage: cheia }); }
async function preencherLogin(p, usuario, senha) {
  await p.getByLabel("Usuário").fill(usuario);
  await p.getByLabel("Senha", { exact: true }).fill(senha);
  await p.getByRole("button", { name: "Entrar", exact: true }).click();
}
async function entrar(p, usuario, senha = "sos12345") {
  await p.goto(URL);
  await preencherLogin(p, usuario, senha);
  await p.locator(".kpis").waitFor();
}
/** Espera a transição da troca de aba terminar (a tela entra com um efeito de 0,3 s). */
const fimTransicao = (p) => p.waitForFunction(() => !document.querySelector(".troca-tela")?.getAnimations().some((a) => a.playState === "running"));
const kpi = async (p, rotulo) => Number(await p.locator(".kpi", { hasText: rotulo }).locator(".kpi-valor").innerText());

// ── Supervisor ──
const p = await novaPagina();
await p.goto(URL);
await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await p.goto(URL);
await foto(p, "01-login");
assert.ok(await p.locator(".login-logo").evaluate((i) => i.complete && i.naturalWidth > 0), "logo da Print carregada");
await preencherLogin(p, "ana", "senha-errada");
assert.match(await p.locator(".erro-texto").innerText(), /Usuário ou senha incorretos/);
await entrar(p, "ana");
assert.ok(await p.locator(".marca-print").evaluate((i) => i.complete && i.naturalWidth > 0), "logo no menu");
assert.match(await p.locator(".quem").innerText(), /ana/);
ok("login com usuário e senha (senha errada recusada), logo da Print na entrada e no menu");
const quadro = () => p.locator(".orbe-ia").evaluate((c) => c.toDataURL());
const q1 = await quadro(); await p.waitForTimeout(400); const q2 = await quadro();
assert.notEqual(q1, q2, "círculo de IA animando");
assert.ok((await p.locator(".assistente-aviso").innerText()).length > 5, "assistente com aviso");
assert.match(await p.locator(".faixa-demo").innerText(), /fictícios/);
// gaveta do menu: recolhe e abre de novo pelo botão
const btnMenu = p.getByRole("button", { name: "Menu" });
await btnMenu.click(); await p.waitForTimeout(700);
assert.equal(await p.locator(".lateral").isVisible(), false, "gaveta recolhida");
await btnMenu.click(); await p.waitForTimeout(700);
assert.ok(await p.locator(".lateral").isVisible(), "gaveta aberta");
// tema: auto -> dia -> noite -> auto
const tema = () => p.evaluate(() => document.documentElement.dataset.tema);
await p.locator(".btn-tema").click(); assert.equal(await tema(), "claro", "tema dia");
await p.locator(".btn-tema").click(); assert.equal(await tema(), "escuro", "tema noite");
await p.locator(".btn-tema").click(); assert.match(await p.locator(".btn-tema").innerText(), /Auto/i);
ok("menu em gaveta e tema dia/noite");
const parados = await kpi(p, "Veículos parados agora");
const criticos = await kpi(p, "Críticos agora");
assert.ok(parados > 10 && criticos > 0, `kpis ${parados}/${criticos}`);
assert.equal(await p.locator(".pagina.dashboard .grade-cards").count(), 0, "dashboard só com indicadores (sem cards)");
await p.waitForTimeout(400);
await foto(p, "02-dashboard", true);
// o número do topo abre a aba Atendimento com os cards
await p.locator(".kpi", { hasText: "Veículos parados agora" }).click();
await p.locator(".pagina.atendimento .grade-cards .card-veiculo").first().waitFor();
const abertos = Number(await p.locator(".pn-chips .seg", { hasText: "Em aberto" }).locator("b").innerText());
const nCards = await p.locator(".grade-cards .card-veiculo").count();
assert.equal(nCards, abertos, "um card por chamado aberto");
assert.ok(nCards >= parados);
ok(`dashboard → atendimento: ${parados} parados, ${criticos} críticos, ${nCards} cards na aba Atendimento`);
await foto(p, "02b-atendimento");

// borda = cor do atendente; selo de alerta separado
const primeiro = p.locator(".card-veiculo").first();
const borda = await primeiro.evaluate((e) => getComputedStyle(e).borderTopColor);
assert.ok(await primeiro.locator(".pill-alerta.nivel-critico").count(), "primeiro card é o mais crítico");
ok(`card ordenado por gravidade; contorno ${borda}`);

// filtros
await p.locator(".pn-chips .seg", { hasText: "Críticos" }).click();
assert.equal(await p.locator(".grade-cards .card-veiculo").count(), criticos);
await p.locator(".pn-chips .seg", { hasText: "Críticos" }).click();
await p.locator(".legenda-atendentes").getByRole("button", { name: /Carlos/ }).click();
const doCarlos = await p.locator(".grade-cards .card-veiculo").count();
const coresCarlos = await p.locator(".grade-cards .card-veiculo").evaluateAll((els) => [...new Set(els.map((e) => getComputedStyle(e).borderTopColor))]);
assert.deepEqual(coresCarlos, ["rgb(37, 99, 235)"], "todos os cards do Carlos em azul");
await p.locator(".legenda-atendentes").getByRole("button", { name: /Carlos/ }).click();
await p.getByLabel("Placa").first().fill("DEM0A10");
assert.equal(await p.locator(".grade-cards .card-veiculo").count(), 1);
await p.getByRole("button", { name: /Limpar filtros/ }).click();
ok(`filtros: críticos, atendente (${doCarlos} do Carlos, todos azuis), placa`);

// reporte rápido pelo card (pop-up), gravado com o nome de quem está logado
const cardRep = p.locator(".grade-cards .card-veiculo").first();
const placaRep = await cardRep.getAttribute("data-placa");
await cardRep.locator(".cv-btn-reporte").click();
assert.ok(!(await p.evaluate(() => location.hash)).includes("chamados/"), "botão do card não abre o chamado");
const modalRep = p.locator(".modal");
assert.match(await modalRep.locator(".rr-autor").innerText(), /Ana/);
await modalRep.getByLabel("Texto do reporte").fill("Motorista avisou barulho no eixo traseiro — teste e2e");
await foto(p, "02b-reporte-card");
await modalRep.getByRole("button", { name: "Registrar report" }).click();
await modalRep.locator(".rr-lista li", { hasText: "barulho no eixo traseiro" }).waitFor();
assert.match(await modalRep.locator(".rr-lista li").first().innerText(), /Ana[\s\S]*barulho no eixo traseiro/);
await foto(p, "02c-reporte-card-salvo");
await modalRep.getByRole("button", { name: "Fechar" }).last().click();
assert.ok(await p.locator(`.card-veiculo[data-placa="${placaRep}"] .cv-qtd`).count(), "card mostra contador de reportes");
const salvoRep = await p.evaluate(() => JSON.parse(localStorage.getItem("gestao-sos-demo-v6")).reportes.find((r) => r.descricao.includes("eixo traseiro")));
assert.equal(salvoRep.usuario_nome.split(" ")[0], "Ana");
assert.equal(salvoRep.placa, placaRep);
ok(`reporte pelo card: pop-up grava texto com nome (${salvoRep.usuario_nome}) e data na placa ${placaRep}`);

// mapa
await p.locator('a[href="#/mapa"]').first().click();
await p.locator(".marcador").first().waitFor();
await fimTransicao(p);
const marcadores = await p.locator(".marcador").count();
assert.ok(marcadores > 5);
await p.locator(".marcador").last().dispatchEvent("click");
await p.locator(".painel-mapa").waitFor();
await p.locator(".painel-mapa .btn-icone").click();
await p.locator(".mapa-item").first().click();   // também pela lista ao lado do mapa
await p.locator(".painel-mapa").waitFor();
assert.match(await p.locator(".painel-mapa").innerText(), /FICTÍCIA/);
ok(`mapa: ${marcadores} marcadores, painel com posição marcada como fictícia`);
await foto(p, "03-mapa");
await p.locator(".painel-mapa").getByRole("button", { name: /Abrir atendimento completo/ }).click();
await p.locator(".linha-tempo").waitFor();
ok("painel do mapa abre o atendimento completo");

// abertura de O.S. no formato do painel antigo: carregado/vazio no topo, placa → Sascar (modelo, marca, KM travado),
// Matriz de Defeitos, filial automática entre as 14 fixas
await p.getByRole("button", { name: "+ Abrir O.S." }).click();
const janela = p.getByRole("dialog", { name: "Nova Ordem de Serviço" });
await janela.waitFor();
assert.match(await janela.innerText(), /(Bom dia|Boa tarde|Boa noite), Ana\./);
assert.equal(await janela.locator(".os-filial").count(), 14, "14 filiais fixas");
assert.match(await janela.locator(".os-filiais").innerText(), /Belém[\s\S]*Vitória da Conquista/);
const criar = p.getByRole("button", { name: "Criar O.S.", exact: true });
assert.ok(await criar.isDisabled(), "sem carga não cria");
assert.match(await p.locator(".os-falta-carga").innerText(), /CARREGADO ou VAZIO/);
const placaDemo = await p.evaluate(() => JSON.parse(localStorage.getItem("gestao-sos-demo-v6")).veiculos[30].placa);
await janela.getByLabel("Placa *").fill(placaDemo.slice(0, 4));
assert.ok(await janela.locator(".os-sugestoes li").count() > 0, "lista das placas da frota");
await janela.getByLabel("Placa *").fill(placaDemo);
await janela.locator(".os-sascar.ok").waitFor();
assert.match(await janela.locator(".os-sascar").innerText(), /Demonstração/);
assert.ok((await janela.getByLabel("Modelo").inputValue()).length > 1, "modelo preenchido pela consulta");
assert.ok(Number(await janela.getByLabel("Quilometragem").inputValue()) > 0, "KM preenchido pela consulta");
assert.ok(await janela.getByLabel("Quilometragem").evaluate((e) => e.readOnly), "KM travado quando vem do odômetro");
assert.equal(await janela.locator('.os-filial[aria-checked="true"]').count(), 1, "filial vem do cadastro do veículo");
const tipoCad = await p.evaluate((pl) => { const d = JSON.parse(localStorage.getItem("gestao-sos-demo-v6")); const v = d.veiculos.find((x) => x.placa === pl); return d.tipos_veiculo.find((t) => t.id === v.tipo_veiculo_id); }, placaDemo);
assert.match(await janela.locator(".os-tipologia").innerText(), /AUTOMÁTICO[\s\S]*do cadastro da placa/);
if (["cavalo", "carreta", "caminhao", "toco", "van"].includes(tipoCad.desenho)) assert.equal(await janela.locator('.os-tipo[aria-checked="true"]').count(), 1, "figura do cadastro marcada");
else assert.equal(await janela.getByLabel("Outro tipo de veículo").inputValue(), tipoCad.id);
await foto(p, "04a-abrir-os-sascar");
await janela.getByLabel("Placa *").fill("TST1A23");
await janela.locator(".os-sascar.ok", { hasText: "não encontrada" }).waitFor();
assert.equal(await janela.getByLabel("Modelo").inputValue(), "", "placa nova limpa o modelo anterior");
assert.ok(!(await janela.getByLabel("Quilometragem").evaluate((e) => e.readOnly)), "sem leitura da Sascar o KM é digitado");
await janela.getByLabel("Modelo").fill("FH 540");
await janela.getByLabel("Marca").fill("Volvo");
await janela.locator('.os-tipo[aria-checked="true"]', { hasText: "Cavalo" }).waitFor();
assert.match(await janela.locator(".os-tipologia").innerText(), /AUTOMÁTICO[\s\S]*pelo modelo "FH 540"/);
assert.deepEqual((await janela.locator(".os-tipo[role=radio]").allInnerTexts()).map((t) => t.trim()), ["Van", "Toco", "Truck", "Carreta", "Cavalo"], "5 figuras na ordem");
await janela.getByLabel("Modelo").fill("Atego 1719");
await janela.locator('.os-tipo[aria-checked="true"]', { hasText: "Toco" }).waitFor();
await janela.getByLabel("Modelo").fill("Constellation 24.280");
await janela.locator('.os-tipo[aria-checked="true"]', { hasText: "Truck" }).waitFor();
await foto(p, "03c-tipologias-toco-truck");
await janela.getByLabel("Modelo").fill("FH 540");
await janela.locator('.os-tipo[aria-checked="true"]', { hasText: "Cavalo" }).waitFor();
await janela.getByRole("radio", { name: /Truck/ }).click();
assert.match(await janela.locator(".os-tipologia").innerText(), /MANUAL[\s\S]*Escolhida por você/);
await janela.getByLabel("Quilometragem").fill("512345");
await janela.getByRole("radio", { name: "Carregado" }).click();
await janela.getByRole("radio", { name: /Recife/ }).click();
await janela.getByLabel("Descrição do problema *").fill("Pneu traseiro estourado (teste automático)");
await janela.locator(".os-kit", { hasText: /Pneu/ }).waitFor();
assert.match(await janela.locator(".os-kit").innerText(), /Macaco hidráulico/, "kit sugerido pelo sintoma");
await criar.click();
assert.match(await janela.locator(".erro-texto").innerText(), /Matriz de Defeitos/);
await janela.getByLabel("Grupo *").selectOption("BOR");
assert.equal(await janela.getByLabel("Tipo de ocorrência *").evaluate((e) => e.selectedOptions[0].textContent), "Pneu/borracharia", "ocorrência automática pelo grupo");
await janela.getByLabel("Item *").selectOption("Pneu dianteiro");
await janela.getByLabel("Falha *").selectOption("Estourado");
await criar.click();
assert.match(await janela.locator(".erro-texto").innerText(), /complemento/);
await janela.getByLabel("Posição *").fill("1º eixo lado esquerdo");
assert.match(await janela.innerText(), /Código do defeito: 70\.02/);
await janela.getByRole("radio", { name: /Cavalo/ }).click();
assert.equal(await janela.locator('.os-tipo[aria-checked="true"]').innerText(), "Cavalo");
await janela.getByLabel("Motorista", { exact: true }).fill("Motorista Teste");
await janela.getByText("Mais detalhes · local, GPS e fotos").click();
await janela.getByRole("button", { name: /Usar a localização/ }).click();
await p.waitForFunction(() => document.querySelector('input[placeholder="-23.5505"]')?.value);
await janela.locator('input[type=file]').setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a", "hex") });
await foto(p, "04-novo-chamado");
await criar.click();
await p.locator(".detalhe-topo h1", { hasText: "TST-1A23" }).waitFor();
const titulo = await p.locator(".detalhe-topo h1").innerText();
assert.match(titulo, /TST-1A23/);
assert.match(titulo, /#1023/);
assert.match(await p.locator(".linha-tempo").innerText(), /Chamado aberto/);
const dadosOS = await p.locator(".bloco", { hasText: "Dados do chamado" }).innerText();
assert.match(dadosOS, /FH 540 \| Volvo/); assert.match(dadosOS, /BOR › Pneu dianteiro › Estourado \(1º eixo lado esquerdo\) · código 70\.02/); assert.match(dadosOS, /Carregado/i); assert.match(dadosOS, /512\.345 km/); assert.match(dadosOS, /Recife/);
assert.match(await p.locator(".bloco", { hasText: "Fotos e documentos" }).innerText(), /foto\.png/);
assert.equal(await p.locator("img.veic-cavalo").count() > 0, true, "figura de cavalo no chamado");
ok("Nova Ordem de Serviço (formato do painel antigo): carregado/vazio, placa → Sascar (modelo, marca, KM travado), Matriz de Defeitos, 14 filiais, #1023 com localização e anexo");

// atribuir responsável → contorno muda de cor
const cor0 = await p.locator(".detalhe-topo").evaluate((e) => getComputedStyle(e).borderTopColor);
await p.getByRole("button", { name: /ADICIONAR ATUALIZAÇÃO/ }).click();
await p.getByRole("radio", { name: "Trocar responsável" }).click();
await p.locator(".modal").getByLabel("Responsável").selectOption({ label: "● André" });
await p.getByRole("button", { name: "Registrar" }).click();
await p.locator(".modal").waitFor({ state: "detached" });
const cor1 = await p.locator(".detalhe-topo").evaluate((e) => getComputedStyle(e).borderTopColor);
assert.notEqual(cor0, cor1);
assert.equal(cor1, "rgb(124, 58, 237)", "roxo do André");
await p.getByRole("button", { name: /ADICIONAR ATUALIZAÇÃO/ }).click();
await p.getByRole("radio", { name: "Trocar responsável" }).click();
await p.locator(".modal").getByLabel("Responsável").selectOption({ label: "● Ricardo" });
await p.getByRole("button", { name: "Registrar" }).click();
await p.locator(".modal").waitFor({ state: "detached" });
assert.equal(await p.locator(".detalhe-topo").evaluate((e) => getComputedStyle(e).borderTopColor), "rgb(234, 88, 12)", "laranja do Ricardo");
ok("troca de responsável muda o contorno automaticamente (cinza → roxo → laranja)");

// etapas + justificativa + observação + correção
for (const etapa of ["Deslocamento iniciado", "Chegada ao local"]) {
  await p.getByRole("button", { name: /ADICIONAR ATUALIZAÇÃO/ }).click();
  await p.getByLabel("Nova etapa").selectOption({ label: etapa });
  await p.getByLabel("Descrição *").fill(`Teste: ${etapa}`);
  await p.getByRole("button", { name: "Registrar" }).click();
  await p.locator(".modal").waitFor({ state: "detached" });
}
await p.getByRole("button", { name: /ADICIONAR ATUALIZAÇÃO/ }).click();
await p.getByRole("radio", { name: "Observação administrativa" }).click();
assert.match(await p.locator(".dica-relogio").innerText(), /NÃO zera/);
await p.getByLabel("Descrição *").fill("Cliente ligou pedindo previsão");
await p.getByRole("button", { name: "Registrar" }).click();
await p.locator(".modal").waitFor({ state: "detached" });
const itens = p.locator(".lt-item");
assert.match(await itens.first().innerText(), /não zera/i);
await p.getByRole("button", { name: /ADICIONAR ATUALIZAÇÃO/ }).click();
await p.getByRole("radio", { name: "Justificativa de espera" }).click();
await p.getByLabel("Motivo da espera *").fill("Aguardando pneu do fornecedor");
await p.getByRole("button", { name: "Registrar" }).click();
await p.locator(".modal").waitFor({ state: "detached" });
assert.match(await p.locator(".tempos").innerText(), /suspenso/);
await p.locator(".lt-item", { hasText: "Teste: Deslocamento" }).getByRole("button", { name: "Corrigir" }).click();
await p.getByLabel("Descrição *").fill("Correção: saída foi às 14h");
await p.getByRole("button", { name: "Registrar" }).click();
await p.locator(".modal").waitFor({ state: "detached" });
assert.ok(await p.locator(".lt-item.corrigido", { hasText: "Teste: Deslocamento" }).count(), "original mantido e marcado");
assert.equal(await p.locator(".etapas li.atual .etapa-nome").textContent(), "Chegada ao local");
assert.match(await p.locator(".ba-passo.atual").innerText(), /Mecânico no local[\s\S]*\d{2}:\d{2}/, "barra de 5 passos com horário");
ok("linha do tempo: etapas, observação (não zera), justificativa (suspende), correção (original mantido)");

// custo
await p.getByRole("button", { name: "+ Lançar custo" }).click();
await p.getByLabel("Valor (R$)").fill("1.250,50");
await p.getByRole("button", { name: "Salvar" }).click();
await p.locator(".modal").waitFor({ state: "detached" });
assert.match(await p.locator(".bloco", { hasText: "Custos" }).innerText(), /1\.250,50/);
ok("custo lançado no atendimento");
await foto(p, "05-atendimento", true);

// sem aba de reporte; dashboard com mapa operacional e informações; status passo a passo no card
assert.equal(await p.locator('a[href="#/reportar"]').count(), 0, "aba de reporte removida");
assert.equal(await p.getByRole("button", { name: /REPORTAR VEÍCULO/ }).count(), 0);
await p.locator('a[href="#/dashboard"]').first().click();
await p.locator(".pn-kpi-grade .kpi-meta").first().waitFor();
const topoTxt = await p.locator(".pn-kpis").innerText();
for (const t of [/Veículos parados agora/i, /Críticos agora/i, /Sem responsável/i, /Carregados parados/i, /Disponibilidade agora/i]) assert.match(topoTxt, t);
assert.doesNotMatch(await p.locator(".pagina.dashboard").innerText(), /Custo|Pagamento|R\$/, "sem números financeiros no Dashboard");
assert.equal(await p.locator('a[href="#/financeiro"]').count(), 0, "sem tela Financeiro no menu");
assert.equal(await p.locator(".pn-kpis .kpi").count(), 5, "5 números do agora");
// 8 KPIs da operação, cada um com meta e farol
const metasTxt = await p.locator(".pn-kpi-grade").innerText();
for (const t of [/Tempo de resposta/i, /Tempo até o atendimento no local/i, /Tempo até liberar \(MTTR\)/i, /Liberados no prazo \(SLA\)/i, /Disponibilidade da frota/i, /Reincidência/i, /Índice de falha/i, /ficaram críticos/i]) assert.match(metasTxt, t);
assert.equal(await p.locator(".pn-kpi-grade .kpi-meta").count(), 8);
assert.equal(await p.locator(".pn-kpi-grade .kpi-meta .farol").count(), 8, "farol em cada indicador");
assert.match(metasTxt, /meta ≤ 6,0 h/);
const nSug = await p.locator(".pn-sugestoes .sug").count();
assert.ok(nSug >= 1, "sugestões automáticas");
const analTxt = await p.locator(".pn-analise").innerText();
for (const t of [/Chamados por dia/i, /média de 7 dias/i, /Onde o tempo se perde[\s\S]*gargalo/i, /Chamados por filial/i, /Ocorrências que mais se repetem[\s\S]*acumulado/i, /Disponibilidade por filial/i, /Atendentes/i, /Placas reincidentes/i]) assert.match(analTxt, t);
assert.equal(await p.locator(".graf-medidor, .graf-rosca").count(), 0, "sem medidores nem roscas");
const animados = await p.evaluate(() => [...document.querySelectorAll(".pagina.dashboard *")].filter((e) => getComputedStyle(e).animationName !== "none").map((e) => e.className));
assert.deepEqual(animados, [], "nada animado no dashboard");
await p.locator(".graf-linha .graf-caixa").evaluate((e) => e.scrollIntoView({ block: "center" }));
await p.locator(".graf-linha .graf-caixa").hover();
await p.locator(".graf-dica").first().waitFor();
assert.match(await p.locator(".graf-dica").first().innerText(), /média 7 dias/);
// ordem: agora → indicadores com meta + sugestões → análise
const ordem = await p.evaluate(() => [".pn-kpis", ".pn-metas-area", ".pn-analise"].map((q) => document.querySelector(q).getBoundingClientRect().top + scrollY));
assert.deepEqual([...ordem].sort((x, y) => x - y), ordem, "topo → meio → base");
// sugestão automática com botão: distribuir chamados sem responsável
const semAntes = await kpi(p, "Sem responsável");
const sugDist = p.locator(".pn-sugestoes .sug", { hasText: "sem responsável" });
if (semAntes > 0 && await sugDist.count()) {
  await sugDist.getByRole("button", { name: /Atribuir a/ }).click();
  await p.locator(".aviso-ok", { hasText: "atribuído" }).waitFor();
  assert.ok(await kpi(p, "Sem responsável") < semAntes, "distribuição aplicada");
}
// reincidente: clicar filtra a tela pela placa
await p.locator(".pn-analise .pn-tabela", { has: p.locator("th", { hasText: "Último defeito" }) }).locator("tbody tr").first().click();
const placaRein = await p.getByLabel("Placa").first().inputValue();
assert.ok(placaRein.length >= 7, "placa no filtro");
await p.getByRole("button", { name: /Limpar filtros/ }).click();
await p.getByRole("button", { name: "90 dias" }).click();
assert.match(await p.locator(".pn-titulo-analise").innerText(), /90 dias/i);
await p.getByRole("button", { name: "30 dias" }).click();
ok(`dashboard só com indicadores: 5 do agora, 8 com meta e farol, ${nSug} sugestão(ões) automática(s) (distribuir aplicado: ${semAntes} → ${await kpi(p, "Sem responsável")}), análise sem animação`);
// aba Atendimento: fila de cards com o mapa ao lado
await p.locator('a[href="#/atendimento"]').first().click();
await p.locator(".pn-mapa .marcador").first().waitFor();
const lado = await p.evaluate(() => [".pn-fila", ".pn-mapa"].map((q) => document.querySelector(q).getBoundingClientRect()));
assert.ok(lado[1].left >= lado[0].right && lado[1].top < lado[0].bottom, "mapa ao lado da fila: " + JSON.stringify(lado));
assert.ok(await p.locator(".equipe .eq-card").count() >= 5, "faixa da equipe com cada atendente");
const fasesTxt = async (card) => (await card.locator(".cv-fase").allInnerTexts()).map((t) => t.replace(/^✓\s*/, "").split("\n")[0].trim());
const cardAberto = p.locator(".grade-cards .card-veiculo", { has: p.locator(".cv-fase.atual", { hasText: "Aberto" }) }).first();
const placaFase = await cardAberto.getAttribute("data-placa");
assert.deepEqual(await fasesTxt(cardAberto), ["Aberto", "Despachada", "No local", "Em reparo", "Liberado"]);
assert.match(await cardAberto.locator(".cv-sla").innerText(), /Prazo · Despacho/i);
await cardAberto.locator(".cv-fase", { hasText: "Em reparo" }).click();
const mr = p.locator(".modal");
assert.equal(await mr.locator(".apr").count(), 0, "sem checklist");
await mr.getByLabel("Observação da mudança").fill("prestador chegou");
await mr.getByRole("button", { name: /Confirmar: Em reparo/ }).click();
const cardDepois = p.locator(`.card-veiculo[data-placa="${placaFase}"]`);
await cardDepois.locator(".cv-fase.atual", { hasText: "Em reparo" }).waitFor();
assert.equal(await cardDepois.locator(".cv-fase.feita").count(), 3);
assert.match(await cardDepois.locator(".cv-fase.atual").innerText(), /\d{2}:\d{2}/, "horário cravado no passo");
assert.match(await cardDepois.locator(".cv-sla").innerText(), /Prazo · Reparo/i);
await foto(p, "06-status-card");
// Aguardando peça: pausa o prazo e avisa compras/almoxarifado
await cardDepois.getByRole("button", { name: /Peça/ }).click();
await mr.getByRole("button", { name: /Pausar e avisar compras/ }).click();
assert.match(await mr.locator(".erro-texto").innerText(), /falta/i);
await mr.getByLabel("O que falta").fill("Válvula relé do freio");
await mr.getByRole("button", { name: /Pausar e avisar compras/ }).click();
await mr.waitFor({ state: "detached" });
await cardDepois.locator(".cv-sla.sla-pausa").waitFor();
assert.match(await cardDepois.locator(".cv-peca").innerText(), /Válvula relé do freio/);
assert.match(await p.locator(".compras").innerText(), /Válvula relé do freio/);
await foto(p, "06e-aguardando-peca");
await cardDepois.getByRole("button", { name: /Peça chegou/ }).click();
await mr.getByRole("button", { name: /Retomar o reparo/ }).click();
await mr.waitFor({ state: "detached" });
await cardDepois.locator(".cv-sla:not(.sla-pausa)").waitFor();
assert.equal(await cardDepois.locator(".cv-peca").count(), 0);
// Copiar status para o WhatsApp (não envia nada)
await cardDepois.getByRole("button", { name: /WhatsApp/ }).click();
const msg = await mr.locator(".whats-previa").innerText();
assert.match(msg, /Placa: \*[A-Z]{3}-?\d[A-Z0-9]\d{2}\*/);
assert.match(msg, /Status: \*Em reparo\*/);
assert.match(msg, /Responsável:/);
await foto(p, "06f-whatsapp");
await mr.getByRole("button", { name: /Copiar mensagem/ }).click();
await p.locator(".aviso-ok", { hasText: "Mensagem copiada" }).first().waitFor();
await cardDepois.click();
await p.locator(".linha-tempo, .timeline, .detalhe-grade").first().waitFor();
const corpo = await p.locator("body").innerText();
assert.match(corpo, /Status alterado no card para "Em reparo": prestador chegou/);
assert.match(corpo, /Aguardando peça\/terceiro: Peça — Válvula relé do freio/);
assert.match(await p.locator(".evidencias").innerText(), /Antes[\s\S]*Depois[\s\S]*Motorista/i);
assert.match(await p.locator(".kit").innerText(), /Kit para levar/);
await p.waitForTimeout(700); await foto(p, "06g-chamado-barra-evidencias");
ok(`atendimento: card com 5 passos e horário, cronômetro por etapa, peça pausa o prazo e vai para compras, mensagem do WhatsApp (${placaFase})`);
// comunicação entre abas: Carlos muda um card em outra aba e a aba da Ana recebe sozinha (aviso + card piscando)
await p.locator('a[href="#/atendimento"]').first().click();
await p.locator(".troca-tela").waitFor();
assert.notEqual(await p.locator(".troca-tela").evaluate((e) => getComputedStyle(e).animationName), "none", "troca de aba com transição");
const aba2 = await p.context().newPage();
await entrar(aba2, "carlos");
await p.locator('.selo-vivo[data-abas="2"]').waitFor({ timeout: 15000 });
assert.match(await p.locator(".selo-vivo").innerText(), /Ao vivo · 2 abas/);
await aba2.goto(URL + "#/atendimento");
const cardOutra = aba2.locator(".grade-cards .card-veiculo", { has: aba2.locator(".cv-fase.atual", { hasText: "Aberto" }) }).first();
const placaOutra = await cardOutra.getAttribute("data-placa");
await cardOutra.locator(".cv-fase", { hasText: "Despachada" }).click();
await aba2.locator(".modal").getByRole("button", { name: /Confirmar: Viatura despachada/ }).click();
await aba2.locator(".modal").waitFor({ state: "detached" });
await p.locator(".aviso-info", { hasText: /Carlos/ }).first().waitFor({ timeout: 10000 });
await p.locator(`.card-veiculo.recem[data-placa="${placaOutra}"]`).waitFor();
assert.equal(await p.locator(`.card-veiculo[data-placa="${placaOutra}"] .cv-fase.atual`).innerText().then((t) => t.split("\n")[0].trim()), "Despachada");
await foto(p, "06c-comunicacao-entre-abas");
await aba2.close();
ok(`comunicação entre abas: transição na troca de aba; selo "Ao vivo · 2 abas"; mudança do Carlos em ${placaOutra} chegou sozinha na aba da Ana (aviso + card piscando)`);
await p.locator('a[href="#/atendimento"]').first().click();

// liberação: só libera com a forma de pagamento (Faturado com dias ou PIX com chave e valor) e a confirmação do motorista
await cardDepois.locator(".cv-fase").first().waitFor();
await cardDepois.locator(".cv-fase", { hasText: "Liberado" }).click();
const ml = p.locator(".modal");
await ml.getByRole("button", { name: /Confirmar: Liberado/ }).click();
assert.match(await ml.locator(".erro-texto").innerText(), /forma de pagamento/i);
assert.equal(await cardDepois.locator(".cv-fase.atual", { hasText: "Em reparo" }).count(), 1, "sem forma de pagamento não libera");
await ml.getByRole("radio", { name: /PIX/ }).click();
await ml.getByLabel("Tipo da chave PIX").selectOption("cnpj");
await ml.getByLabel("Chave PIX", { exact: true }).fill("00.000.000/0001-00");
await ml.getByRole("button", { name: /Confirmar: Liberado/ }).click();
assert.match(await ml.locator(".erro-texto").innerText(), /valor/i);
await ml.getByRole("radio", { name: /Faturado/ }).click();
await ml.getByRole("button", { name: /Confirmar: Liberado/ }).click();
assert.match(await ml.locator(".erro-texto").innerText(), /dias/i);
await ml.getByRole("radio", { name: /PIX/ }).click();
await ml.getByLabel("Valor do PIX").fill("1.234,56");
await ml.getByLabel("Nome do motorista").fill("Motorista Teste");
await ml.getByRole("button", { name: /Confirmar: Liberado/ }).click();
assert.match(await ml.locator(".erro-texto").innerText(), /assinatura do motorista/i);
const tela = await ml.locator(".assinatura canvas").boundingBox();
await p.mouse.move(tela.x + 30, tela.y + 90); await p.mouse.down();
for (let k = 1; k <= 12; k++) await p.mouse.move(tela.x + 30 + k * 22, tela.y + 90 + Math.sin(k) * 30);
await p.mouse.up();
await ml.locator(".assinatura-rodape", { hasText: "Assinado" }).waitFor();
await foto(p, "06b-liberar-forma-pagamento");
await ml.getByRole("button", { name: /Confirmar: Liberado/ }).click();
await ml.waitFor({ state: "detached" });
await cardDepois.locator(".cv-fase.atual", { hasText: "Liberado" }).waitFor();
const regLib = await p.evaluate(() => JSON.parse(localStorage.getItem("gestao-sos-demo-v6")).atualizacoes.filter((a) => a.etapa === "liberado").at(-1));
assert.match(regLib.descricao, /Forma de pagamento: PIX \(CNPJ: 00\.000\.000\/0001-00\) · R\$\s1\.234,56/);
assert.match(regLib.descricao, /Confirmado pelo motorista: Motorista Teste \(assinatura digital anexada\)/);
assert.ok(regLib.usuario_nome.startsWith("Ana"), "liberação com o nome de quem liberou");
const assin = await p.evaluate((id) => JSON.parse(localStorage.getItem("gestao-sos-demo-v6")).anexos.filter((a) => a.atualizacao_id === id).map((a) => a.nome), regLib.id);
assert.deepEqual(assin, ["assinatura-motorista.png"]);
ok(`liberação: ${placaFase} sem forma de pagamento não libera; PIX exige chave e valor, Faturado exige dias; exige a confirmação do motorista (assinatura anexada)`);

// Modo TV: tela cheia sem menu, troca de quadros, Esc volta
await p.getByRole("link", { name: /Modo TV/ }).click();
await p.locator(".tv .tv-num").first().waitFor();
assert.equal(await p.locator(".lateral").count(), 0, "TV sem menu lateral");
assert.equal(await p.locator(".tv-num").count(), 7);
await p.waitForTimeout(700); await foto(p, "07a-tv-agora");
await p.locator(".tv-abas").getByRole("button", { name: "Fila por etapa" }).click();
assert.equal(await p.locator(".tv-kanban section").count(), 4);
await p.waitForTimeout(700); await foto(p, "07b-tv-fila");
await p.locator(".tv-abas").getByRole("button", { name: "Equipe" }).click();
await p.locator(".tv-equipe .eq-card").first().waitFor();
await p.waitForTimeout(700); await foto(p, "07c-tv-equipe");
await p.locator(".tv-abas").getByRole("button", { name: "Indicadores" }).click();
assert.equal(await p.locator(".tv-ind").count(), 4);
await p.waitForTimeout(700); await foto(p, "07d-tv-indicadores");
await p.keyboard.press("ArrowRight");
await p.locator(".tv[data-quadro=Mapa] .marcador").first().waitFor();
await p.keyboard.press("Escape");
await p.locator(".pagina.atendimento").waitFor();
ok("Modo TV: 5 quadros (agora, fila por etapa, equipe, indicadores, mapa), sem menu, setas trocam, Esc volta ao atendimento");

// cadastros: cor exclusiva e novo tipo de ocorrência
await p.goto(URL + "#/cadastros/atendentes/novo");
await p.getByLabel("Nome *").fill("Novo Atendente");
await p.getByLabel("Usuário de acesso *").fill("Carlos");
await p.getByLabel("Cor do atendente").fill("#0891b2");
await p.getByRole("button", { name: "Salvar" }).click();
assert.match(await p.locator(".modal .erro-texto").innerText(), /Já existe uma pessoa com este usuário/);
await p.getByLabel("Usuário de acesso *").fill("novo atendente");
await p.getByRole("button", { name: "Salvar" }).click();
assert.match(await p.locator(".modal .erro-texto").innerText(), /sem espaço/);
await p.getByLabel("Usuário de acesso *").fill("novo.atendente");
await p.getByLabel("Cor do atendente").fill("#2563eb");
await p.getByRole("button", { name: "Salvar" }).click();
assert.match(await p.locator(".modal .erro-texto").innerText(), /Carlos/);
await p.getByLabel("Cor do atendente").fill("#0891b2");
await p.getByRole("button", { name: "Salvar" }).click();
await p.locator(".modal").waitFor({ state: "detached" });
assert.ok(await p.locator("td", { hasText: "Novo Atendente" }).count());
await p.goto(URL + "#/cadastros/tipos_ocorrencia/novo");
await p.getByLabel("Nome *").fill("Pane seca");
await p.getByRole("button", { name: "Salvar" }).click();
await p.locator(".modal").waitFor({ state: "detached" });
await p.goto(URL + "#/cadastros/veiculos/novo");
await p.getByLabel("Placa *").fill("XX1");
await p.getByRole("button", { name: "Salvar" }).click();
assert.match(await p.locator(".modal .erro-texto").innerText(), /Preencha|inválida/);
await p.keyboard.press("Escape");
ok("cadastros: cor repetida recusada, atendente e tipo de ocorrência criados, placa inválida recusada");
await p.goto(URL + "#/cadastros/tipos_veiculo");
await foto(p, "07-cadastros");

// configurações: limites mudam os alertas
await p.goto(URL + "#/configuracoes");
await p.getByLabel("Atenção", { exact: true }).fill("200");
await p.getByRole("button", { name: "Salvar configurações" }).click();
assert.match(await p.locator(".erro-texto").innerText(), /crescer/);
await p.getByLabel("Atenção", { exact: true }).fill("500"); await p.getByLabel("Alerta", { exact: true }).fill("600"); await p.getByLabel("Crítico", { exact: true }).fill("700");
await p.getByRole("button", { name: "Salvar configurações" }).click();
await p.goto(URL + "#/dashboard");
assert.equal(await kpi(p, "Críticos agora"), 0, "com limites altos não há críticos");
await p.goto(URL + "#/configuracoes");
await p.getByLabel("Atenção", { exact: true }).fill("30"); await p.getByLabel("Alerta", { exact: true }).fill("60"); await p.getByLabel("Crítico", { exact: true }).fill("120");
await p.getByRole("button", { name: "Salvar configurações" }).click();
await p.goto(URL + "#/dashboard");
assert.equal(await kpi(p, "Críticos agora"), criticos);
ok("limites de alerta configuráveis: validação e recálculo dos níveis");
// metas e automação
await p.goto(URL + "#/configuracoes");
await p.getByLabel("Tempo até liberar (h)").fill("4");
await p.getByLabel("Distribuição automática").check();
await p.getByRole("button", { name: "Salvar configurações" }).click();
await p.locator(".aviso-ok", { hasText: "Configurações salvas" }).first().waitFor();
await p.goto(URL + "#/dashboard");
assert.match(await p.locator('.kpi-meta[data-kpi="liberar"]').innerText(), /meta ≤ 4,0 h/);
assert.match(await p.locator(".kpi", { hasText: "Sem responsável" }).innerText(), /distribuição automática ligada/);
await p.goto(URL + "#/configuracoes");
await p.getByRole("button", { name: "Voltar às metas sugeridas" }).click();
await p.getByLabel("Distribuição automática").uncheck();
await p.getByRole("button", { name: "Salvar configurações" }).click();
await p.goto(URL + "#/dashboard");
assert.match(await p.locator('.kpi-meta[data-kpi="liberar"]').innerText(), /meta ≤ 6,0 h/);
ok("metas editáveis (farol recalculado) e distribuição automática ligada nas configurações");

// relatórios, frota, auditoria, notificações
await p.goto(URL + "#/relatorios");
await p.getByRole("button", { name: "Por atendente" }).click();
assert.ok(await p.locator(".tabela tbody tr").count() > 3);
const [xlsx] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "⤓ Excel" }).click()]);
const [pdf] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "⤓ PDF" }).click()]);
assert.match(xlsx.suggestedFilename(), /\.xlsx$/); assert.match(pdf.suggestedFilename(), /\.pdf$/);
const tam = (await fs.promises.stat(await xlsx.path())).size;
assert.ok(tam > 3000, "excel com conteúdo");
ok(`relatórios: abas e exportação Excel (${tam} bytes) e PDF`);
await foto(p, "08-relatorios");
assert.equal(await p.locator('a[href="#/frota"]').count(), 0, "sem botão Frota no menu");
await p.goto(URL + "#/auditoria");
assert.ok(await p.locator("td", { hasText: "Ana (Supervisora)" }).count() > 5);
await p.goto(URL + "#/notificacoes");
assert.match(await p.locator(".tabela").innerText(), /NÃO ENVIADA/);
assert.doesNotMatch(await p.locator(".tabela").innerText(), /Enviada\b/);
ok("sem aba Frota; auditoria e notificações (nenhuma marcada como enviada)");
await foto(p, "10-notificacoes");

// ── Recorrência, mensagens por etapa e relatório de fechamento (supervisora) ──
await p.goto(URL + "#/dashboard");
await p.locator(".sug-abas").waitFor();
await p.getByRole("tab", { name: /Mensagens por etapa/ }).click();
const nMsg = await p.locator(".msg-item").count();
assert.ok(nMsg > 0, "aba Mensagens por etapa lista as atualizações recentes");
await p.locator(".msg-item .msg-cab").first().click();
assert.match(await p.locator(".msg-item.aberta .whats-previa").innerText(), /SOS Print OS #\d+/);
await p.waitForTimeout(400); await foto(p, "14-sugestoes-mensagens");
await p.getByRole("tab", { name: /Ações/ }).click();
await p.goto(URL + "#/atendimento");
await p.locator(".grade-cards .card-veiculo").first().waitFor();
const nRec = await p.locator(".cv-rec").count();
const recDemo = await p.evaluate(() => { const d = JSON.parse(localStorage.getItem("gestao-sos-demo-v6")); const n = {}; d.chamados.forEach((c) => (n[c.placa] = (n[c.placa] ?? 0) + 1)); return Object.entries(n).filter(([, v]) => v >= 2).map(([k]) => k); });
assert.ok(recDemo.length > 0, "a demonstração tem placas com mais de um chamado");
const chRec = await p.evaluate((pls) => JSON.parse(localStorage.getItem("gestao-sos-demo-v6")).chamados.filter((c) => pls.includes(c.placa)).sort((a, b) => b.aberto_em.localeCompare(a.aberto_em))[0].id, recDemo);
await p.goto(URL + `#/chamados/${chRec}`);
await p.locator(".detalhe-topo h1").waitFor();
const temRec = await p.locator(".recorrencia").count();
const btnMsg = p.getByRole("button", { name: /^Mensagem: / }).first();
await btnMsg.click();
await p.locator(".modal .whats-previa, .modal pre, .modal .msg-texto").first().waitFor();
assert.match(await p.locator(".modal").innerText(), /SOS Print OS #/);
await p.keyboard.press("Escape");
ok(`recorrência (${nRec} card(s) marcados, bloco no chamado: ${temRec ? "sim" : "não"}) e mensagem pronta por etapa na linha do tempo`);
await p.goto(URL + "#/fechamento");
await p.locator(".fc-kpis").waitFor();
await p.getByRole("button", { name: "Mês passado" }).click();
await p.getByRole("button", { name: "Este mês" }).click();
await p.getByLabel("De", { exact: true }).fill("2020-01-01");
await p.locator(".fc-sugestoes li").first().waitFor();
const nSugF = await p.locator(".fc-sugestoes li").count();
const nLinhas = await p.locator(".fc-lista tbody tr").count();
assert.ok(nSugF >= 1 && nLinhas > 0, "fechamento com chamados e sugestões");
const filialNome = await p.getByLabel("Filial").locator("option").nth(1).innerText();
await p.getByLabel("Filial").selectOption({ index: 1 });
const nFil = await p.locator(".fc-lista tbody tr").count();
assert.ok(nFil <= nLinhas, "filtro por filial reduz a lista");
await p.getByLabel("Filial").selectOption("");
await p.waitForTimeout(400); await foto(p, "15-fechamento", true);
ok(`relatório de fechamento: ${nLinhas} chamados, ${nSugF} sugestão(ões), filtro ${filialNome} → ${nFil}`);

// ── Supervisor define a senha de cada pessoa ──
await p.goto(URL + "#/cadastros/usuarios");
assert.match(await p.locator(".tabela").innerText(), /carlos/);
await p.goto(URL + "#/cadastros/usuarios/us-carlos");
await p.getByLabel("Nova senha").fill("carlos-nova-1");
await p.getByRole("button", { name: "Definir senha" }).click();
await p.locator(".aviso", { hasText: "Senha de Carlos definida" }).waitFor();
await p.locator(".modal").getByRole("button", { name: "Cancelar" }).click();
await p.getByRole("button", { name: "Sair" }).click();
await preencherLogin(p, "carlos", "sos12345");
assert.match(await p.locator(".erro-texto").innerText(), /incorretos/, "senha antiga não vale mais");
await preencherLogin(p, "carlos", "carlos-nova-1");
await p.locator(".kpis").waitFor();
assert.match(await p.locator(".quem").innerText(), /Carlos/);
await p.getByRole("button", { name: "Sair" }).click();
ok("supervisor define a senha do Carlos; senha antiga recusada, nova aceita");

// ── Equipe SOS (Carlos) ──
const e = await novaPagina();
await e.goto(URL);
await entrar(e, "carlos");
await e.goto(URL + "#/atendimento");
await e.locator(".grade-cards .card-veiculo").first().waitFor();
const cores = await e.locator(".grade-cards .card-veiculo").evaluateAll((els) => new Set(els.map((x) => getComputedStyle(x).borderTopColor)).size);
assert.ok(cores > 2, "atendente técnico vê os chamados de todos os atendentes");
// cadastros: inclui e altera, mas não exclui; usuários e senhas só o gestor
await e.goto(URL + "#/cadastros/veiculos");
await e.locator(".tabela tbody tr").first().click();
await e.locator(".modal").waitFor();
assert.equal(await e.locator(".modal").getByRole("button", { name: "Excluir" }).count(), 0, "atendente não exclui");
await e.keyboard.press("Escape");
await e.goto(URL + "#/cadastros/usuarios");
assert.equal(await e.getByRole("button", { name: /\+ Novo/ }).count(), 0, "atendente não cria acessos");
await e.goto(URL + "#/configuracoes");
assert.equal(await e.locator(".vazio", { hasText: "não tem acesso" }).count(), 0, "atendente edita configurações");
// atende um chamado de outro atendente
await e.goto(URL + "#/atendimento");
await e.locator(".chip-atendente", { hasText: "Marcos" }).click();
await e.locator(".card-veiculo").first().click();
await e.getByRole("button", { name: /ADICIONAR ATUALIZAÇÃO/ }).click();
assert.ok((await e.locator(".tipos-atualizacao button").count()) > 1, "atendente registra andamento em chamado de outro");
await e.keyboard.press("Escape");
await e.getByRole("button", { name: /Enviar minha localização/ }).click();
await e.locator(".aviso-ok", { hasText: "Localização" }).waitFor();
ok("atendente técnico: vê todos os chamados, atualiza chamado de outro, edita cadastros e configurações, mas não exclui nem cria acessos");

// ── Pedido de exclusão: o atendente pede, o administrador decide ──
const chPedir = await e.evaluate(() => { const d = JSON.parse(localStorage.getItem("gestao-sos-demo-v6")); return d.chamados.find((c) => c.etapa === "aberto") ?? d.chamados[0]; });
await e.goto(URL + `#/chamados/${chPedir.id}`);
await e.locator(".detalhe-topo h1").waitFor();
assert.equal(await e.getByRole("button", { name: "Excluir O.S." }).count(), 0, "atendente não exclui O.S.");
await e.getByRole("button", { name: "Solicitar exclusão" }).click();
await e.locator(".modal").getByRole("button", { name: "Enviar pedido" }).click();
assert.match(await e.locator(".modal .erro-texto").innerText(), /motivo/i, "motivo obrigatório");
await e.getByLabel("Motivo da exclusão").fill("Aberta em duplicidade");
await e.locator(".modal").getByRole("button", { name: "Enviar pedido" }).click();
await e.locator(".aviso", { hasText: "Pedido de exclusão enviado" }).waitFor();
await e.goto(URL + "#/cadastros/marcas");
await e.locator(".tabela tbody tr").first().click();
await e.locator(".modal").getByRole("button", { name: "Solicitar exclusão" }).click();
await e.getByLabel("Motivo da exclusão").fill("Cadastrada errada");
await e.getByRole("button", { name: "Enviar pedido" }).click();
await e.locator(".aviso", { hasText: "Pedido de exclusão enviado" }).last().waitFor();
await e.keyboard.press("Escape");
await e.goto(URL + "#/exclusoes");
await e.locator(".exclusoes .tabela").waitFor();
assert.equal(await e.locator(".sol-pendente").count(), 2, "atendente vê os 2 pedidos pendentes");
assert.equal(await e.getByRole("button", { name: "Aprovar e excluir" }).count(), 0, "atendente não decide");
await e.getByRole("button", { name: "Sair" }).click();
await entrar(e, "adm");
assert.match(await e.locator('a[href="#/exclusoes"]').innerText(), /2/, "selo com 2 pedidos no menu");
await e.goto(URL + "#/exclusoes");
await e.locator(".sol-pendente").first().waitFor();
await fimTransicao(e); await e.waitForTimeout(700); await foto(e, "16-pedidos-exclusao");
await e.locator(".sol-pendente", { hasText: "Marca" }).getByRole("button", { name: "Recusar" }).click();
await e.locator(".modal").getByRole("button", { name: "Recusar" }).click();
assert.match(await e.locator(".modal .erro-texto").innerText(), /recus/i, "recusa exige motivo");
await e.getByLabel("Motivo da recusa").fill("A marca está em uso");
await e.locator(".modal").getByRole("button", { name: "Recusar" }).click();
await e.locator(".sol-recusada").waitFor();
await e.locator(".sol-pendente", { hasText: "O.S." }).getByRole("button", { name: "Aprovar e excluir" }).click();
await e.locator(".modal").getByRole("button", { name: "Excluir de vez" }).click();
await e.locator(".sol-aprovada").waitFor();
const depoisExc = await e.evaluate((id) => { const d = JSON.parse(localStorage.getItem("gestao-sos-demo-v6")); return { existe: d.chamados.some((c) => c.id === id), linhas: d.atualizacoes.filter((a) => a.chamado_id === id).length,
  aud: d.auditoria.find((a) => a.entidade === "chamados" && a.entidade_id === id && a.acao === "excluir") }; }, chPedir.id);
assert.ok(!depoisExc.existe && depoisExc.linhas === 0, "O.S. excluída com a linha do tempo");
assert.ok(depoisExc.aud && JSON.stringify(depoisExc.aud).includes("Aberta em duplicidade"), "auditoria guarda a exclusão com o motivo");
await e.goto(URL + "#/auditoria");
assert.ok(await e.locator("td", { hasText: "Administrador" }).count() > 0);
ok(`exclusão: atendente pede (O.S. #${chPedir.numero} e marca), administrador recusa uma com motivo e aprova a outra; auditoria registra`);
// o gestor exclui direto, com motivo
const chDireto = await e.evaluate(() => JSON.parse(localStorage.getItem("gestao-sos-demo-v6")).chamados.find((c) => c.etapa === "liberado" || c.etapa === "encerrado"));
await e.goto(URL + `#/chamados/${chDireto.id}`);
await e.getByRole("button", { name: "Excluir O.S." }).click();
await e.getByLabel("Motivo da exclusão").fill("Teste de exclusão direta");
await e.getByRole("button", { name: "Excluir de vez" }).click();
await e.waitForURL(/#\/chamados$/);
assert.equal(await e.evaluate((id) => JSON.parse(localStorage.getItem("gestao-sos-demo-v6")).chamados.some((c) => c.id === id), chDireto.id), false);
ok("administrador exclui uma O.S. direto, com motivo");

// ── Gerente: só acompanha ──
const g = await novaPagina();
await entrar(g, "gerente");
const menuG = (await g.locator(".lateral nav a").allInnerTexts()).map((t) => t.trim());
assert.ok(menuG.some((t) => /Dashboard/.test(t)) && menuG.some((t) => /Atendimento/.test(t)), "gerente vê dashboard e atendimento");
assert.ok(!menuG.some((t) => /Cadastros|Configurações|Auditoria|exclusão|fechamento/i.test(t)), "gerente não vê telas de gestão: " + menuG.join(","));
assert.equal(await g.getByRole("button", { name: /Abrir O\.S\./ }).count(), 0, "gerente não abre O.S.");
await g.goto(URL + "#/atendimento");
await g.locator(".grade-cards .card-veiculo").first().waitFor();
assert.equal(await g.getByRole("button", { name: /Novo socorro rápido/ }).count(), 0);
assert.equal(await g.locator(".cv-btn-reporte").count(), 0, "gerente não registra report");
assert.equal(await g.locator(".cv-fase:not([disabled])").count(), 0, "gerente não muda etapa pelo card");
await g.locator(".grade-cards .card-veiculo").first().click();
await g.locator(".detalhe-topo h1").waitFor();
assert.equal(await g.getByRole("button", { name: /ADICIONAR ATUALIZAÇÃO|Solicitar exclusão|Excluir O\.S\.|Lançar custo/ }).count(), 0, "chamado só leitura para o gerente");
await g.waitForTimeout(700); await foto(g, "17-gerente-chamado");
await g.goto(URL + "#/cadastros");
await g.locator(".vazio", { hasText: "não tem acesso" }).waitFor();
ok("gerente: vê dashboard, atendimento, mapa e chamados, sem nenhum botão de alteração");

// ── Administrador ──
const ad = await novaPagina();
await ad.goto(URL);
await entrar(ad, "adm");
await ad.goto(URL + "#/cadastros/veiculos");
await ad.locator(".tabela tbody tr").first().click();
await ad.locator(".modal").getByRole("button", { name: "Excluir" }).waitFor();
await ad.keyboard.press("Escape");
await ad.goto(URL + "#/cadastros/usuarios");
await ad.getByRole("button", { name: /\+ Novo/ }).waitFor();
ok("administrador: exclui cadastros e define acessos, como o supervisor");

// ── Filial ──
const f = await novaPagina({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await f.goto(URL);
await entrar(f, "filial-sp");
await f.locator(".pn-kpis").waitFor();
await foto(f, "11-celular-dashboard", true);
await f.goto(URL + "#/atendimento");
await f.locator(".card-veiculo").first().waitFor();
const cidades = await f.locator(".card-veiculo .cv-linhas > div").evaluateAll((els) => els.filter((d) => d.querySelector("dt")?.textContent === "Filial").map((d) => d.querySelector("dd").textContent));
assert.ok(cidades.length && cidades.every((c) => c === "São Paulo"), "filial vê só a sua: " + cidades.join(","));
await foto(f, "11b-celular-atendimento");
await f.locator(".card-veiculo").first().click();
await f.getByRole("button", { name: /ADICIONAR ATUALIZAÇÃO/ }).click();
const tipos = await f.locator(".tipos-atualizacao button").allInnerTexts();
assert.deepEqual(tipos, ["Observação administrativa"], "filial só registra observação");
await f.keyboard.press("Escape");
await foto(f, "12-celular-atendimento");
await f.getByRole("button", { name: "Menu" }).click();
await foto(f, "13-celular-menu");
ok("filial (celular): vê só a própria filial e só registra observação");

await browser.close();
if (erros.length) { console.error("Erros no navegador:\n" + erros.join("\n")); process.exit(1); }
console.log(`\nTODOS OS ${passos} PASSOS PASSARAM`);
