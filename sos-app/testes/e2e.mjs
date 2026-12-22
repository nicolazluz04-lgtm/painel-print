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
const abertos = await kpi(p, "Chamados abertos");
const criticos = await kpi(p, "Críticos");
assert.ok(abertos > 10 && criticos > 0, `kpis ${abertos}/${criticos}`);
const nCards = await p.locator(".grade-cards .card-veiculo").count();
assert.equal(nCards, abertos, "um card por chamado aberto");
ok(`dashboard: ${abertos} abertos, ${criticos} críticos, ${nCards} cards`);
await p.waitForTimeout(400);
await foto(p, "02-dashboard");

// borda = cor do atendente; selo de alerta separado
const primeiro = p.locator(".card-veiculo").first();
const borda = await primeiro.evaluate((e) => getComputedStyle(e).borderTopColor);
assert.ok(await primeiro.locator(".pill-alerta.nivel-critico").count(), "primeiro card é o mais crítico");
ok(`card ordenado por gravidade; contorno ${borda}`);

// filtros
await p.locator(".kpi", { hasText: "Críticos" }).click();
assert.equal(await p.locator(".grade-cards .card-veiculo").count(), criticos);
await p.locator(".kpi", { hasText: "Críticos" }).click();
await p.getByRole("button", { name: /Carlos/ }).first().click();
const doCarlos = await p.locator(".grade-cards .card-veiculo").count();
const coresCarlos = await p.locator(".grade-cards .card-veiculo").evaluateAll((els) => [...new Set(els.map((e) => getComputedStyle(e).borderTopColor))]);
assert.deepEqual(coresCarlos, ["rgb(37, 99, 235)"], "todos os cards do Carlos em azul");
await p.getByRole("button", { name: /Carlos/ }).first().click();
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
const salvoRep = await p.evaluate(() => JSON.parse(localStorage.getItem("gestao-sos-demo-v5")).reportes.find((r) => r.descricao.includes("eixo traseiro")));
assert.equal(salvoRep.usuario_nome.split(" ")[0], "Ana");
assert.equal(salvoRep.placa, placaRep);
ok(`reporte pelo card: pop-up grava texto com nome (${salvoRep.usuario_nome}) e data na placa ${placaRep}`);

// mapa
await p.locator('a[href="#/mapa"]').first().click();
await p.locator(".marcador").first().waitFor();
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
const placaDemo = await p.evaluate(() => JSON.parse(localStorage.getItem("gestao-sos-demo-v5")).veiculos[30].placa);
await janela.getByLabel("Placa *").fill(placaDemo.slice(0, 4));
assert.ok(await janela.locator(".os-sugestoes li").count() > 0, "lista das placas da frota");
await janela.getByLabel("Placa *").fill(placaDemo);
await janela.locator(".os-sascar.ok").waitFor();
assert.match(await janela.locator(".os-sascar").innerText(), /Demonstração/);
assert.ok((await janela.getByLabel("Modelo").inputValue()).length > 1, "modelo preenchido pela consulta");
assert.ok(Number(await janela.getByLabel("Quilometragem").inputValue()) > 0, "KM preenchido pela consulta");
assert.ok(await janela.getByLabel("Quilometragem").evaluate((e) => e.readOnly), "KM travado quando vem do odômetro");
assert.equal(await janela.locator('.os-filial[aria-checked="true"]').count(), 1, "filial vem do cadastro do veículo");
const tipoCad = await p.evaluate((pl) => { const d = JSON.parse(localStorage.getItem("gestao-sos-demo-v5")); const v = d.veiculos.find((x) => x.placa === pl); return d.tipos_veiculo.find((t) => t.id === v.tipo_veiculo_id); }, placaDemo);
assert.match(await janela.locator(".os-tipologia").innerText(), /AUTOMÁTICO[\s\S]*do cadastro da placa/);
if (["cavalo", "carreta", "caminhao", "van"].includes(tipoCad.desenho)) assert.equal(await janela.locator('.os-tipo[aria-checked="true"]').count(), 1, "figura do cadastro marcada");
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
await janela.getByRole("radio", { name: /Truck/ }).click();
assert.match(await janela.locator(".os-tipologia").innerText(), /MANUAL[\s\S]*Escolhida por você/);
await janela.getByLabel("Quilometragem").fill("512345");
await janela.getByRole("radio", { name: "Carregado" }).click();
await janela.getByRole("radio", { name: /Recife/ }).click();
await janela.getByLabel("Descrição do problema *").fill("Pneu traseiro estourado (teste automático)");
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
await p.getByLabel("Responsável").selectOption({ label: "● André" });
await p.getByRole("button", { name: "Registrar" }).click();
await p.locator(".modal").waitFor({ state: "detached" });
const cor1 = await p.locator(".detalhe-topo").evaluate((e) => getComputedStyle(e).borderTopColor);
assert.notEqual(cor0, cor1);
assert.equal(cor1, "rgb(124, 58, 237)", "roxo do André");
await p.getByRole("button", { name: /ADICIONAR ATUALIZAÇÃO/ }).click();
await p.getByRole("radio", { name: "Trocar responsável" }).click();
await p.getByLabel("Responsável").selectOption({ label: "● Ricardo" });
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
assert.equal(await p.locator(".etapas li.atual .etapa-nome").innerText(), "Chegada ao local");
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
await p.locator(".pn-mapa .marcador").first().waitFor();
const topoTxt = await p.locator(".pn-kpis").innerText();
for (const t of [/Chamados abertos/i, /Críticos/i, /Tempo médio até liberar/i, /Custo do mês/i, /Pagamentos pendentes/i]) assert.match(topoTxt, t);
assert.equal(await p.locator(".pn-kpis .kpi").count(), 5, "5 números no topo");
const analTxt = await p.locator(".pn-analise").innerText();
for (const t of [/Chamados por dia/i, /média de 7 dias/i, /Onde o tempo se perde[\s\S]*gargalo/i, /Chamados por filial/i, /Ocorrências que mais se repetem[\s\S]*acumulado/i, /Placas reincidentes/i]) assert.match(analTxt, t);
assert.equal(await p.locator(".graf-medidor, .graf-rosca").count(), 0, "sem medidores nem roscas");
const animados = await p.evaluate(() => [...document.querySelectorAll(".pagina.dashboard *")].filter((e) => { const cs = getComputedStyle(e); return cs.animationName !== "none" && e.closest(".card-veiculo") == null && e.closest(".mapa-operacional, .leaflet-container") == null; }).map((e) => e.className));
assert.deepEqual(animados, [], "nada animado no dashboard");
await p.locator(".graf-linha .graf-caixa").evaluate((e) => e.scrollIntoView({ block: "center" }));
await p.locator(".graf-linha .graf-caixa").hover();
await p.locator(".graf-dica").first().waitFor();
assert.match(await p.locator(".graf-dica").first().innerText(), /média 7 dias/);
// ordem: números → fila e mapa lado a lado → análise
const ordem = await p.evaluate(() => [".pn-kpis", ".pn-meio", ".pn-analise"].map((q) => document.querySelector(q).getBoundingClientRect().top + scrollY));
assert.deepEqual([...ordem].sort((x, y) => x - y), ordem, "topo → meio → base");
const lado = await p.evaluate(() => [".pn-fila", ".pn-mapa"].map((q) => document.querySelector(q).getBoundingClientRect()));
assert.ok(lado[1].left >= lado[0].right && lado[1].top < lado[0].bottom, "mapa ao lado da fila: " + JSON.stringify(lado));
// reincidente: clicar filtra a tela pela placa
await p.locator(".pn-tabela tbody tr").first().click();
const placaRein = await p.getByLabel("Placa").first().inputValue();
assert.ok(placaRein.length >= 7, "placa no filtro");
assert.ok(await p.locator(".grade-cards .card-veiculo").count() <= 1);
await p.getByRole("button", { name: /Limpar filtros/ }).click();
await p.getByRole("button", { name: "90 dias" }).click();
assert.match(await p.locator(".pn-titulo-analise").innerText(), /90 dias/i);
await p.getByRole("button", { name: "30 dias" }).click();
const cardAberto = p.locator(".grade-cards .card-veiculo", { has: p.locator(".cv-fase.atual", { hasText: "Aberto" }) }).first();
const placaFase = await cardAberto.getAttribute("data-placa");
await cardAberto.locator(".cv-fase", { hasText: "Em serviço" }).click();
await p.locator(".modal").getByLabel("Observação da mudança").fill("prestador chegou");
await p.locator(".modal").getByRole("button", { name: /Confirmar: Em serviço/ }).click();
const cardDepois = p.locator(`.card-veiculo[data-placa="${placaFase}"]`);
await cardDepois.locator(".cv-fase.atual", { hasText: "Em serviço" }).waitFor();
assert.equal(await cardDepois.locator(".cv-fase.feita").count(), 2);
await foto(p, "06-status-card");
await cardDepois.click();
await p.locator(".linha-tempo, .timeline, .detalhe-grade").first().waitFor();
assert.match(await p.locator("body").innerText(), /Status alterado no card para "Em serviço": prestador chegou/);
ok(`dashboard novo (5 números, fila + mapa, análise sem animação) e status no card: ${placaFase} Aberto → Em serviço na linha do tempo`);
await p.locator('a[href="#/dashboard"]').first().click();

// financeiro: passo "Pagamento" no card (antes de Liberado) → PIX com chave e valor → tela do João → confirmar só com comprovante e NF
await cardDepois.locator(".cv-fase").first().waitFor();
assert.equal(await cardDepois.locator(".cv-fase").count(), 5, "Aberto, Aguard. prestador, Em serviço, Pagamento, Liberado");
assert.deepEqual((await cardDepois.locator(".cv-fase").allInnerTexts()).map((t) => t.replace(/^✓\s*/, "").replace(/\s+/g, " ")), ["Aberto", "Aguard. prestador", "Em serviço", "Pagamento", "Liberado"]);
await cardDepois.locator(".cv-fase", { hasText: "Pagamento" }).click();
const mp = p.getByRole("dialog", { name: "Enviar para pagamento" });
await mp.getByRole("button", { name: "OK · enviar ao financeiro" }).click();
assert.match(await mp.locator(".erro-texto").innerText(), /Faturado ou PIX/);
// Faturado: dias faturado e vencimento calculado
await mp.getByRole("radio", { name: /Faturado/ }).click();
await mp.getByRole("button", { name: "28 dias" }).click();
assert.equal(await mp.getByLabel("Dias faturado *").inputValue(), "28");
assert.match(await mp.innerText(), /Vencimento: \d{2}\/\d{2}\/\d{4}/);
// PIX: chave e valor do prestador
await mp.getByRole("radio", { name: /PIX/ }).click();
await mp.getByLabel("Prestador *").fill("Guincho Teste E2E");
await mp.getByLabel("CPF / CNPJ").fill("00.000.000/0001-00");
await mp.getByLabel("Pedido de compras (se tiver)").fill("PC-777");
await mp.getByRole("button", { name: "OK · enviar ao financeiro" }).click();
assert.match(await mp.locator(".erro-texto").innerText(), /PIX/);
await mp.getByLabel("Tipo da chave PIX *").selectOption("cnpj");
await mp.getByLabel("Chave PIX *", { exact: true }).fill("00.000.000/0001-00");
await mp.getByRole("button", { name: "OK · enviar ao financeiro" }).click();
assert.match(await mp.locator(".erro-texto").innerText(), /valor/);
await mp.getByLabel("Valor (R$) *").fill("1.234,56");
await foto(p, "06b-solicitar-pagamento");
await mp.getByRole("button", { name: "OK · enviar ao financeiro" }).click();
await cardDepois.locator(".cv-fase.atual", { hasText: "Pagamento" }).waitFor();
await cardDepois.locator(".cv-pagto", { hasText: "Pendente" }).waitFor();
assert.ok(Number(await p.locator(".nav-badge").innerText()) >= 1, "badge do financeiro no menu");
await p.locator('a[href="#/financeiro"]').first().click();
const pgNovo = p.locator(".pg-card", { hasText: "Guincho Teste E2E" });
await pgNovo.waitFor();
const txtPg = await pgNovo.innerText();
assert.match(txtPg, new RegExp(placaFase.slice(0, 3)));
assert.match(txtPg, /R\$\s?1\.234,56/);
assert.match(txtPg, /PC-777/);
assert.match(txtPg, /\bPIX\b/);
assert.match(txtPg, /Ana \(Supervisora\)/);
assert.match(txtPg, /O\.S\.\s*#\d+/);
assert.match(txtPg, /✗ Comprovante de pagamento[\s\S]*✗ Nota fiscal/);
await foto(p, "06c-financeiro", true);
await pgNovo.getByRole("button", { name: "Recusar" }).click();
await p.locator(".modal").getByRole("button", { name: "Recusar" }).click();
assert.match(await p.locator(".modal .erro-texto").innerText(), /motivo/);
await p.keyboard.press("Escape");
await pgNovo.getByRole("button", { name: /Confirmar pagamento/ }).click();
const mPag = p.locator(".modal");
const btnConf = mPag.getByRole("button", { name: /✓ Confirmar pagamento/ });
assert.ok(await btnConf.isDisabled(), "sem comprovante e NF não confirma");
const arq = (nome) => ({ name: nome, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 teste") });
await mPag.locator('[data-doc="comprovante"] input[type=file]').setInputFiles(arq("comprovante.pdf"));
assert.ok(await btnConf.isDisabled(), "só o comprovante ainda deixa pendente");
await mPag.getByRole("button", { name: "Deixar pendente" }).click();
assert.match(await pgNovo.locator(".pg-status").innerText(), /Pendente/);
await pgNovo.getByRole("button", { name: /Confirmar pagamento/ }).click();
await mPag.locator('[data-doc="comprovante"] input[type=file]').setInputFiles(arq("comprovante.pdf"));
await mPag.locator('[data-doc="nota_fiscal"] input[type=file]').setInputFiles(arq("nf-123.pdf"));
await foto(p, "06d-confirmar-pagamento");
await btnConf.click();
await p.locator(".abas button", { hasText: "Pagos" }).click();
const pgPago = p.locator(".pg-card", { hasText: "Guincho Teste E2E" });
await pgPago.locator(".pg-status", { hasText: "Pago" }).waitFor();
await pgPago.locator(".pg-carimbo", { hasText: "PAGO" }).waitFor();
assert.match(await pgPago.innerText(), /✓ Comprovante de pagamento[\s\S]*✓ Nota fiscal/);
const docsPg = await p.evaluate(() => JSON.parse(localStorage.getItem("gestao-sos-demo-v5")).anexos.filter((a) => a.documento).map((a) => a.documento).sort());
assert.deepEqual(docsPg, ["comprovante", "nota_fiscal"]);
const obsPg = await p.evaluate(() => JSON.parse(localStorage.getItem("gestao-sos-demo-v5")).atualizacoes.find((a) => a.tipo === "observacao" && a.descricao.includes("confirmado: Guincho Teste E2E")));
assert.ok(obsPg && obsPg.usuario_nome.startsWith("Ana"), "pagamento na linha do tempo");
const custoPg = await p.evaluate(() => JSON.parse(localStorage.getItem("gestao-sos-demo-v5")).custos.find((c) => c.fornecedor === "Guincho Teste E2E"));
assert.equal(custoPg.valor, 1234.56);
await p.locator('a[href="#/dashboard"]').first().click();
await cardDepois.locator(".cv-fase", { hasText: "Liberado" }).click();
await p.locator(".modal").getByRole("button", { name: /Confirmar: Liberado/ }).click();
await cardDepois.locator(".cv-fase.atual", { hasText: "Liberado" }).waitFor();
assert.equal(await cardDepois.locator(".cv-fase.feita", { hasText: "Pagamento" }).count(), 1);
ok(`financeiro: ${placaFase} Em serviço → Pagamento (Faturado com dias / PIX com chave e valor) → tela do financeiro; confirmar exige comprovante e NF (só um = pendente); pago vira custo → Liberado`);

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
assert.equal(await kpi(p, "Críticos"), 0, "com limites altos não há críticos");
await p.goto(URL + "#/configuracoes");
await p.getByLabel("Atenção", { exact: true }).fill("30"); await p.getByLabel("Alerta", { exact: true }).fill("60"); await p.getByLabel("Crítico", { exact: true }).fill("120");
await p.getByRole("button", { name: "Salvar configurações" }).click();
await p.goto(URL + "#/dashboard");
assert.equal(await kpi(p, "Críticos"), criticos);
ok("limites de alerta configuráveis: validação e recálculo dos níveis");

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

// ── Analista financeiro ──
const fin = await novaPagina();
await fin.goto(URL);
await preencherLogin(fin, "joao", "sos12345");
await fin.locator(".pg-card").first().waitFor();
assert.match(await fin.locator("h1").innerText(), /Financeiro/);
assert.equal(await fin.locator('a[href="#/cadastros"]').count(), 1, "financeiro vê os cadastros");
const pendFin = await fin.locator(".pg-card").count();
assert.match(await fin.locator(".quem").innerText(), /João \(Financeiro\)/);
await fin.locator(".pg-card").first().getByRole("button", { name: /Confirmar pagamento/ }).click();
await fin.locator(".modal").getByRole("button", { name: "Deixar pendente" }).click();
assert.equal(await fin.locator(".pg-card").count(), pendFin, "sem documentos continua pendente");
await fin.locator(".pg-card").first().getByRole("button", { name: /Confirmar pagamento/ }).click();
const mFin = fin.locator(".modal");
await mFin.locator('[data-doc="comprovante"] input[type=file]').setInputFiles({ name: "comp.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF") });
await mFin.locator('[data-doc="nota_fiscal"] input[type=file]').setInputFiles({ name: "nf.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF") });
const vPago = mFin.getByLabel("Valor pago (R$) *");
if (await vPago.count()) await vPago.fill("500,00");
await mFin.getByRole("button", { name: /✓ Confirmar pagamento/ }).click();
await mFin.waitFor({ state: "detached" });
assert.equal(await fin.locator(".pg-card").count(), pendFin - 1);
ok(`analista financeiro (João): entra direto no Financeiro (${pendFin} pendentes); sem comprovante e NF fica pendente; com os dois confirma; vê também os cadastros`);

// ── Equipe SOS (Carlos) ──
const e = await novaPagina();
await e.goto(URL);
await entrar(e, "carlos");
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
await e.goto(URL + "#/dashboard");
await e.locator(".chip-atendente", { hasText: "Marcos" }).click();
await e.locator(".card-veiculo").first().click();
await e.getByRole("button", { name: /ADICIONAR ATUALIZAÇÃO/ }).click();
assert.ok((await e.locator(".tipos-atualizacao button").count()) > 1, "atendente registra andamento em chamado de outro");
await e.keyboard.press("Escape");
await e.getByRole("button", { name: /Enviar minha localização/ }).click();
await e.locator(".aviso-ok", { hasText: "Localização" }).waitFor();
ok("atendente técnico: vê todos os chamados, atualiza chamado de outro, edita cadastros e configurações, mas não exclui nem cria acessos");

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
const cidades = await f.locator(".card-veiculo .cv-linhas > div").evaluateAll((els) => els.filter((d) => d.querySelector("dt")?.textContent === "Filial").map((d) => d.querySelector("dd").textContent));
assert.ok(cidades.length && cidades.every((c) => c === "São Paulo"), "filial vê só a sua: " + cidades.join(","));
await foto(f, "11-celular-dashboard");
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
