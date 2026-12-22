// Varredura de botões: entra com cada um dos 5 perfis, passa por todas as telas que ele vê,
// clica em cada botão visível (abre e fecha janelas) e registra erros da página.
// Depois faz ações reais (incluir, alterar, excluir, configurar, abrir O.S., atualizar) e confere a Auditoria.
// Uso: URL=http://localhost:5180/ node testes/varredura.mjs   (modo demonstração, dados fictícios)
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");

const URL = process.env.URL ?? "http://localhost:5180/";
const CHAVE = "gestao-sos-demo-v5";
const PERFIS = [
  { login: "ana", nome: "Supervisor" }, { login: "adm", nome: "Administrador" }, { login: "marcos", nome: "Atendente técnico" },
  { login: "joao", nome: "Analista financeiro" }, { login: "filial-sp", nome: "Filial" },
];
const CADASTROS = ["usuarios", "filiais", "motoristas", "veiculos", "marcas", "modelos", "tipos_veiculo", "tipos_ocorrencia", "responsaveis", "categorias_despesa"];
const NAO_CLICAR = /^(Sair)$/;
const relatorio = [];
const b = await chromium.launch();

async function novaSessao() {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.route("**/config.js", (r) => r.fulfill({ contentType: "application/javascript", body: "window.SOS_CONFIG = { SUPABASE_URL: '', SUPABASE_ANON_KEY: '', PERMITIR_DEMO: true };" }));
  await ctx.route(/tile|openstreetmap|cartocdn|arcgis/, (r) => r.fulfill({ status: 204, body: "" }));
  const p = await ctx.newPage();
  const erros = [];
  p.on("pageerror", (e) => erros.push(`JS: ${e.message}`));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|favicon/.test(m.text())) erros.push(`console: ${m.text().slice(0, 160)}`); });
  p.on("dialog", (d) => d.dismiss());
  return { ctx, p, erros };
}
async function entrar(p, login) {
  await p.goto(URL);
  await p.getByLabel("Usuário").fill(login);
  await p.getByLabel("Senha", { exact: true }).fill("sos12345");
  await p.getByRole("button", { name: "Entrar", exact: true }).click();
  await p.locator(".conteudo, main").first().waitFor();
  await p.waitForTimeout(600);
}
async function fecharJanelas(p) {
  for (let k = 0; k < 3 && (await p.locator(".modal, [role=dialog]").count()); k++) { await p.keyboard.press("Escape"); await p.waitForTimeout(150); }
}

async function varrerTela(p, erros, rota) {
  await p.goto(URL + "#/" + rota); await p.waitForTimeout(500);
  const sel = "main button:visible, .conteudo button:visible, .pagina button:visible";
  const total = Math.min(await p.locator(sel).count(), 70);
  let clicados = 0, pulados = 0; const antes = erros.length; const falhas = [];
  for (let i = 0; i < total; i++) {
    await p.goto(URL + "#/" + rota); await p.waitForTimeout(150); await fecharJanelas(p);
    const bt = p.locator(sel).nth(i);
    if (!(await bt.count())) break;
    const nome = ((await bt.innerText().catch(() => "")) || (await bt.getAttribute("aria-label")) || "").trim().replace(/\s+/g, " ").slice(0, 40);
    if (NAO_CLICAR.test(nome) || await bt.isDisabled()) { pulados++; continue; }
    try { await bt.click({ timeout: 2500 }); clicados++; } catch (e) { falhas.push(`${nome}: ${e.message.split("\n")[0].slice(0, 80)}`); }
    await p.waitForTimeout(200);
    await fecharJanelas(p);
  }
  return { rota, botoes: total, clicados, pulados, falhas, erros: erros.slice(antes) };
}

for (const perfil of PERFIS) {
  const { ctx, p, erros } = await novaSessao();
  await entrar(p, perfil.login);
  const telas = await p.locator(".lateral a[href^='#/']").evaluateAll((as) => as.map((a) => a.getAttribute("href").slice(2)));
  const rotas = [];
  for (const t of telas) {
    if (t === "cadastros") rotas.push(...CADASTROS.map((c) => `cadastros/${c}`));
    else rotas.push(t);
  }
  const idChamado = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).chamados.find((c) => c.etapa !== "encerrado")?.id, CHAVE);
  if (telas.includes("chamados") && idChamado) rotas.push(`chamados/${idChamado}`);
  const res = [];
  for (const r of rotas) res.push(await varrerTela(p, erros, r));
  relatorio.push({ perfil: perfil.nome, telas, res });
  await ctx.close();
}

// ── Ações reais e conferência na Auditoria (Administrador) ──
const { ctx, p, erros } = await novaSessao();
await entrar(p, "adm");
const contarAud = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)).auditoria.length, CHAVE);
const inicio = await contarAud();
// incluir, alterar e excluir uma marca
await p.goto(URL + "#/cadastros/marcas");
await p.getByRole("button", { name: /\+ Novo/ }).click();
await p.locator(".modal").getByLabel(/Nome/).first().fill("Marca Auditoria");
await p.locator(".modal").getByRole("button", { name: /Salvar/ }).click();
await p.locator(".tabela tbody tr", { hasText: "Marca Auditoria" }).click();
await p.locator(".modal").getByLabel(/Nome/).first().fill("Marca Auditoria 2");
await p.locator(".modal").getByRole("button", { name: /Salvar/ }).click();
await p.locator(".tabela tbody tr", { hasText: "Marca Auditoria 2" }).click();
await p.locator(".modal").getByRole("button", { name: "Excluir" }).click();
await p.waitForTimeout(200);
const conf = p.locator(".modal").last().getByRole("button", { name: /Excluir|Confirmar|Sim/ }).last();
if (await conf.count()) await conf.click();
await p.waitForTimeout(300);
// configuração
await p.goto(URL + "#/configuracoes");
await p.getByLabel("Atenção", { exact: true }).fill("31");
await p.getByRole("button", { name: "Salvar configurações" }).click();
await p.waitForTimeout(300);
await p.getByLabel("Atenção", { exact: true }).fill("30");
await p.getByRole("button", { name: "Salvar configurações" }).click();
await p.waitForTimeout(300);
// abrir O.S. e registrar andamento
await p.getByRole("button", { name: "+ Abrir O.S." }).click();
const j = p.getByRole("dialog", { name: "Nova Ordem de Serviço" });
await j.getByRole("radio", { name: "Vazio" }).click();
await j.getByLabel("Placa *").fill("AUD1T23");
await j.locator(".os-sascar.ok").waitFor();
await j.getByLabel("Modelo").fill("Actros 2045");
await j.getByLabel("Quilometragem").fill("1000");
await j.getByRole("radio", { name: /Recife/ }).click();
await j.getByLabel("Grupo *").selectOption("BOR");
await j.getByLabel("Item *").selectOption("Pneu dianteiro");
await j.getByLabel("Falha *").selectOption("Estourado");
await j.getByLabel("Posição *").fill("1º eixo");
await j.getByLabel("Descrição do problema *").fill("Teste de auditoria");
const tipoAuto = await j.locator('.os-tipo[aria-checked="true"]').innerText();
await p.getByRole("button", { name: "Criar O.S.", exact: true }).click();
await p.locator(".detalhe-topo h1", { hasText: "AUD-1T23" }).waitFor();
await p.getByRole("button", { name: /ADICIONAR ATUALIZAÇÃO/ }).click();
await p.locator(".modal textarea").first().fill("Prestador a caminho (teste de auditoria)");
await p.locator(".modal").getByRole("button", { name: /Registrar|Salvar|Adicionar/ }).last().click();
await p.waitForTimeout(400);
const novos = await p.evaluate(([k, n]) => JSON.parse(localStorage.getItem(k)).auditoria.slice(0, JSON.parse(localStorage.getItem(k)).auditoria.length - n)
  .map((a) => `${a.acao} ${a.entidade} · ${a.usuario_nome}`), [CHAVE, inicio]);
await p.goto(URL + "#/auditoria");
await p.getByLabel("Buscar").fill("marcas");
const telaAud = await p.locator(".tabela").innerText();
const espera = [/inserir marcas/, /alterar marcas/, /excluir marcas/, /alterar config/, /inserir chamados/, /inserir atualizacoes/];
const auditoria = espera.map((r) => ({ acao: r.source, ok: novos.some((x) => r.test(x)) }));
const todosComNome = novos.every((x) => x.endsWith("Administrador"));
await ctx.close();
await b.close();

// ── Relatório ──
let ok = true;
for (const r of relatorio) {
  const bot = r.res.reduce((s, x) => s + x.clicados, 0);
  const err = r.res.flatMap((x) => x.erros.map((e) => `${x.rota}: ${e}`));
  const fal = r.res.flatMap((x) => x.falhas.map((e) => `${x.rota}: ${e}`));
  if (err.length) ok = false;
  console.log(`\n■ ${r.perfil}: ${r.res.length} telas, ${bot} botões clicados, ${err.length} erros, ${fal.length} botões que não responderam`);
  console.log("  telas: " + r.res.map((x) => `${x.rota}(${x.clicados})`).join(" · "));
  err.slice(0, 10).forEach((e) => console.log("  ✗ " + e));
  fal.slice(0, 10).forEach((e) => console.log("  ! " + e));
}
console.log(`\n■ Auditoria (${novos.length} registros novos, todos com o nome de quem fez: ${todosComNome ? "sim" : "NÃO"}) · tipologia automática na O.S.: ${tipoAuto}`);
auditoria.forEach((a) => { if (!a.ok) ok = false; console.log(`  ${a.ok ? "✓" : "✗"} ${a.acao}`); });
console.log("  tela de Auditoria filtrada por 'marcas': " + (/Marca Auditoria/.test(telaAud) || /marcas/i.test(telaAud) ? "mostra os registros" : "NÃO mostra"));
console.log(ok && todosComNome ? "\nVARREDURA SEM ERROS" : "\nVARREDURA COM PROBLEMAS");
