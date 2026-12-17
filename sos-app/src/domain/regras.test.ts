import { describe, expect, it } from "vitest";
import { formatarDuracao, monitorar, nivelPorMinutos, registroValido, validarLimites } from "./alertas";
import { faseDoCard, FASES_CARD, aplicarAtualizacao, eventosDaMudanca, normalizarPlaca, placaValida, situacao, validarAtualizacao } from "./regras";
import { podeAtribuir, podeAtualizarChamado, podeConfigurar, podeEditarCadastros, podeExcluir, podeVerChamado, podeVerTela } from "./permissoes";
import { CONFIG_PADRAO, type Chamado, type Usuario } from "./tipos";
import { dadosDeExemplo } from "../data/exemplo";
import { montarRelatorio, reincidencias, tempoAtendimentoMin } from "../lib/relatorios";

const agora = new Date("2026-12-16T15:00:00Z");
const atras = (min: number) => new Date(agora.getTime() - min * 60000).toISOString();
const chamado = (p: Partial<Chamado> = {}): Chamado => ({
  id: "c", numero: 1, veiculo_id: null, placa: "ABC1D23", filial_id: "f1", motorista_nome: "", motorista_telefone: "", tipo_veiculo_id: null, modelo: "", km: null, carga: null,
  local_descricao: "", lat: null, lng: null, tipo_ocorrencia_id: null, descricao: "x", aberto_em: atras(200), aberto_por: null, atendente_id: "carlos",
  prioridade: "media", etapa: "execucao", ultima_valida_em: atras(10), espera_ate: null, espera_motivo: null, liberado_em: null, encerrado_em: null, ...p,
});
const cfg = CONFIG_PADRAO;

describe("níveis de alerta (30/60/120 min)", () => {
  it.each([[0, "normal"], [29, "normal"], [30, "atencao"], [59, "atencao"], [60, "alerta"], [119, "alerta"], [120, "critico"], [999, "critico"]])("%i min → %s", (m, n) => {
    expect(nivelPorMinutos(m, cfg)).toBe(n);
  });
  it("usa os limites configurados pelo supervisor", () => {
    expect(nivelPorMinutos(20, { ...cfg, limite_atencao: 15, limite_alerta: 25, limite_critico: 40 })).toBe("atencao");
    expect(nivelPorMinutos(40, { ...cfg, limite_atencao: 15, limite_alerta: 25, limite_critico: 40 })).toBe("critico");
  });
  it("valida limites crescentes", () => {
    expect(validarLimites({ limite_atencao: 30, limite_alerta: 60, limite_critico: 120 })).toBeNull();
    expect(validarLimites({ limite_atencao: 60, limite_alerta: 60, limite_critico: 120 })).toMatch(/crescer/);
    expect(validarLimites({ limite_atencao: 0, limite_alerta: 60, limite_critico: 120 })).toMatch(/maiores/);
  });
});

describe("monitoramento: tempo total × tempo sem atualização", () => {
  it("separa os dois relógios", () => {
    const m = monitorar(chamado({ aberto_em: atras(200), ultima_valida_em: atras(70) }), cfg, agora);
    expect(m.minutosTotal).toBe(200);
    expect(m.minutosSemAtualizacao).toBe(70);
    expect(m.nivel).toBe("alerta");
  });
  it("liberado não alerta e o tempo total para na liberação", () => {
    const m = monitorar(chamado({ etapa: "liberado", liberado_em: atras(50), ultima_valida_em: atras(500) }), cfg, agora);
    expect(m.nivel).toBe("liberado");
    expect(m.minutosTotal).toBe(150);
  });
  it("espera justificada suspende o relógio e, vencida, volta a contar do fim da espera", () => {
    expect(monitorar(chamado({ ultima_valida_em: atras(300), espera_ate: atras(-30) }), cfg, agora)).toMatchObject({ nivel: "normal", emEsperaJustificada: true });
    expect(monitorar(chamado({ ultima_valida_em: atras(300), espera_ate: atras(45) }), cfg, agora)).toMatchObject({ nivel: "atencao", minutosSemAtualizacao: 45 });
  });
  it("sem a regra de justificativa, a espera não conta", () => {
    expect(monitorar(chamado({ ultima_valida_em: atras(300), espera_ate: atras(-30) }), { ...cfg, justificativa_suspende: false }, agora).nivel).toBe("critico");
  });
  it("formata durações", () => {
    expect(formatarDuracao(45)).toBe("45min");
    expect(formatarDuracao(125)).toBe("2h05");
    expect(formatarDuracao(60 * 26)).toBe("1d 2h");
  });
});

describe("linha do tempo", () => {
  it("observação administrativa NÃO zera o relógio", () => {
    expect(registroValido("observacao", cfg)).toBe(false);
    const r = aplicarAtualizacao(chamado({ ultima_valida_em: atras(90) }), { tipo: "observacao", descricao: "cobrando" }, cfg, agora);
    expect(r.valida).toBe(false);
    expect(r.patch.ultima_valida_em).toBeUndefined();
  });
  it("andamento operacional e mudança de etapa zeram", () => {
    expect(aplicarAtualizacao(chamado(), { tipo: "operacional", descricao: "trocando peça" }, cfg, agora).patch.ultima_valida_em).toBe(agora.toISOString());
    const e = aplicarAtualizacao(chamado(), { tipo: "etapa", etapa: "liberado", descricao: "ok" }, cfg, agora);
    expect(e.patch).toMatchObject({ etapa: "liberado", liberado_em: agora.toISOString(), ultima_valida_em: agora.toISOString() });
  });
  it("justificativa limita o prazo ao máximo configurado", () => {
    const r = aplicarAtualizacao(chamado(), { tipo: "justificativa", descricao: "peça", espera_ate: new Date(agora.getTime() + 10 * 3600_000).toISOString() }, cfg, agora);
    expect(Date.parse(r.espera_ate!) - agora.getTime()).toBe(cfg.justificativa_max_min * 60000);
    expect(r.patch.espera_motivo).toBe("peça");
  });
  it("troca de responsável não zera; a primeira atribuição muda o status e zera", () => {
    expect(aplicarAtualizacao(chamado(), { tipo: "atribuicao", atendente_id: "marcos", descricao: "" }, cfg, agora)).toMatchObject({ valida: false, patch: { atendente_id: "marcos" } });
    expect(aplicarAtualizacao(chamado({ etapa: "aberto", atendente_id: null }), { tipo: "atribuicao", atendente_id: "marcos", descricao: "" }, cfg, agora))
      .toMatchObject({ valida: true, patch: { etapa: "responsavel_atribuido" } });
  });
  it("valida registros", () => {
    expect(validarAtualizacao(chamado(), { tipo: "etapa", etapa: "execucao", descricao: "x" })).toMatch(/já está/);
    expect(validarAtualizacao(chamado(), { tipo: "operacional", descricao: "  " })).toMatch(/Descreva/);
    expect(validarAtualizacao(chamado({ etapa: "encerrado" }), { tipo: "operacional", descricao: "x" })).toMatch(/encerrado/);
    expect(validarAtualizacao(chamado({ etapa: "encerrado" }), { tipo: "observacao", descricao: "x" })).toBeNull();
  });
  it("gera os eventos de notificação", () => {
    expect(eventosDaMudanca(null, chamado())).toEqual(["novo_chamado"]);
    expect(eventosDaMudanca(chamado({ atendente_id: null }), chamado({ atendente_id: "x", etapa: "responsavel_atribuido" }))).toEqual(["responsavel_atribuido", "mudanca_status"]);
    expect(eventosDaMudanca(chamado(), chamado({ etapa: "liberado" }))).toEqual(["veiculo_liberado"]);
  });
  it("situação resumida", () => {
    expect(situacao(chamado({ etapa: "aberto" }))).toBe("aguardando_atendimento");
    expect(situacao(chamado({ etapa: "aguardando" }))).toBe("aguardando_peca");
    expect(situacao(chamado({ etapa: "deslocamento" }))).toBe("em_atendimento");
  });
  it("placas antigas e Mercosul", () => {
    expect(placaValida("abc-1234")).toBe(true);
    expect(placaValida("ABC1D23")).toBe(true);
    expect(placaValida("AB12345")).toBe(false);
    expect(normalizarPlaca("abc-1d23")).toBe("ABC1D23");
  });
});

describe("permissões por perfil", () => {
  const u = (p: Partial<Usuario>): Usuario => ({ id: "u", nome: "", login: "u", email: "", perfil: "equipe", cor: "#000000", atendente: true, filial_id: null, telefone: "", ativo: true, ...p });
  const sup = u({ id: "sup", perfil: "supervisor" }), carlos = u({ id: "carlos" }), fil = u({ id: "fil", perfil: "filial", filial_id: "f1", atendente: false });
  const adm = u({ id: "adm", perfil: "adm", atendente: false }), fin = u({ id: "fin", perfil: "financeiro", atendente: false });
  it("telas: atendente técnico, financeiro, supervisor e adm veem tudo; filial não", () => {
    for (const x of [sup, adm, carlos, fin]) for (const t of ["configuracoes", "cadastros", "relatorios", "auditoria", "financeiro"] as const) expect(podeVerTela(x, t)).toBe(true);
    expect(podeVerTela(fil, "relatorios")).toBe(false);
    expect(podeVerTela(fil, "cadastros")).toBe(false);
  });
  it("todos os perfis gerais veem e editam todos os chamados; filial só a sua", () => {
    for (const x of [sup, adm, carlos, fin]) {
      expect(podeVerChamado(x, chamado({ atendente_id: "marcos" }))).toBe(true);
      expect(podeAtualizarChamado(x, chamado({ atendente_id: "marcos" }))).toBe(true);
      expect(podeAtribuir(x, chamado({ atendente_id: "marcos" }), "outro")).toBe(true);
      expect(podeEditarCadastros(x, "veiculos")).toBe(true);
      expect(podeConfigurar(x)).toBe(true);
    }
    expect(podeVerChamado(fil, chamado({ filial_id: "f2" }))).toBe(false);
    expect(podeAtualizarChamado(fil, chamado())).toBe(false);
    expect(podeEditarCadastros(fil, "veiculos")).toBe(false);
  });
  it("excluir e definir acessos: só supervisor e adm", () => {
    expect(podeExcluir(sup)).toBe(true);
    expect(podeExcluir(adm)).toBe(true);
    expect(podeExcluir(carlos)).toBe(false);
    expect(podeExcluir(fin)).toBe(false);
    expect(podeExcluir(fil)).toBe(false);
    expect(podeEditarCadastros(adm, "usuarios")).toBe(true);
    expect(podeEditarCadastros(carlos, "usuarios")).toBe(false);
    expect(podeEditarCadastros(fin, "usuarios")).toBe(false);
  });
});

describe("dados de exemplo e relatórios", () => {
  const d = dadosDeExemplo(agora);
  it("todos os dados de exemplo são marcados como fictícios", () => {
    expect(d.chamados.every((c) => c.demo && c.placa.startsWith("DEM"))).toBe(true);
    expect(d.posicoes.every((p) => p.fonte === "demo")).toBe(true);
    expect(d.usuarios.every((u) => u.email.endsWith("@exemplo.invalid"))).toBe(true);
  });
  it("cores dos atendentes são exclusivas", () => {
    const cores = d.usuarios.filter((u) => u.atendente).map((u) => u.cor);
    expect(new Set(cores).size).toBe(cores.length);
  });
  it("cobre todos os níveis de alerta e situações", () => {
    const niveis = new Set(d.chamados.map((c) => monitorar(c, d.config, agora).nivel));
    for (const n of ["normal", "atencao", "alerta", "critico", "liberado"]) expect(niveis).toContain(n);
    expect(d.chamados.some((c) => monitorar(c, d.config, agora).emEsperaJustificada)).toBe(true);
  });
  it("relatório agrega por filial, atendente e reincidência", () => {
    const r = montarRelatorio(d, { de: "", ate: "", filial: "", atendente: "", ocorrencia: "", placa: "" });
    expect(r.resumo.chamados).toBe(d.chamados.length);
    expect(r.porFilial.reduce((s, x) => s + x.chamados, 0)).toBe(d.chamados.length);
    expect(r.resumo.custoTotal).toBeCloseTo(d.custos.reduce((s, x) => s + x.valor, 0), 2);
    expect(r.reincidencia.length).toBeGreaterThan(0);
    expect(tempoAtendimentoMin(chamado({ etapa: "liberado", aberto_em: atras(100), liberado_em: atras(40) }))).toBe(60);
    expect(reincidencias([chamado(), chamado({ id: "c2" })], [], 2)[0]).toMatchObject({ placa: "ABC1D23", total: 2 });
  });
});

describe("status passo a passo do card", () => {
  it("agrupa as 10 etapas em Aberto, Aguardando prestador, Em serviço e Liberado", () => {
    const nome = (e: Parameters<typeof faseDoCard>[0]) => FASES_CARD[faseDoCard(e)]?.nome;
    expect(["aberto", "equipe_acionada", "responsavel_atribuido"].map((e) => nome(e as never))).toEqual(["Aberto", "Aberto", "Aberto"]);
    expect(nome("deslocamento")).toBe("Aguardando prestador");
    expect(nome("chegada")).toBe("Aguardando prestador");
    expect(nome("diagnostico")).toBe("Em serviço");
    expect(nome("aguardando")).toBe("Em serviço");
    expect(nome("liberado")).toBe("Liberado");
    expect(nome("encerrado")).toBe("Liberado");
    expect(faseDoCard("cancelado")).toBe(-1);
  });
});

import { documentosFaltando, transicaoPagamento, validarPagamento, vencimentoFaturado, type NovoPagamento } from "./financeiro";
import { podeDecidirPagamento, podeSolicitarPagamento, podeVerPagamento, podeAbrirChamado } from "./permissoes";
describe("financeiro", () => {
  const base: NovoPagamento = { prestador_nome: "Guincho X", prestador_documento: "", prestador_telefone: "", servico: "Guincho", valor: 500, categoria_id: null,
    faturado: false, pix_tipo: "cpf", pix_chave: "000", vencimento: null, nota_fiscal: "", pedido_compra: "", observacao: "", dias_faturado: null };
  const us = (perfil: Usuario["perfil"], id = "u"): Usuario => ({ id, nome: id, login: id, email: "", perfil, cor: "#000000", atendente: perfil === "equipe", filial_id: perfil === "filial" ? "f1" : null, telefone: "", ativo: true });
  it("valida PIX ou faturado", () => {
    expect(validarPagamento(base)).toBeNull();
    expect(validarPagamento({ ...base, pix_chave: " " })).toMatch(/chave PIX/);
    expect(validarPagamento({ ...base, faturado: true, pix_tipo: null, pix_chave: "" })).toMatch(/dias faturado/);
    expect(validarPagamento({ ...base, faturado: true, dias_faturado: 400 })).toMatch(/dias faturado/);
    expect(validarPagamento({ ...base, faturado: true, dias_faturado: 28, valor: 0 })).toBeNull(); // faturado: valor pode vir com a NF
    expect(validarPagamento({ ...base, valor: 0 })).toMatch(/valor/);
    expect(validarPagamento({ ...base, prestador_nome: " " })).toMatch(/prestador/);
  });
  it("faturado: vencimento pelos dias; confirmação exige comprovante e nota fiscal", () => {
    expect(vencimentoFaturado(28, new Date(2026, 11, 17))).toBe("2027-01-14");
    expect(documentosFaltando([])).toEqual(["Comprovante de pagamento", "Nota fiscal"]);
    expect(documentosFaltando([{ documento: "comprovante" }])).toEqual(["Nota fiscal"]);
    expect(documentosFaltando([{ documento: "comprovante" }, { documento: "nota_fiscal" }])).toEqual([]);
  });
  it("transições de status", () => {
    expect(transicaoPagamento("pendente", "aprovar")).toBe("aprovado");
    expect(transicaoPagamento("aprovado", "pagar")).toBe("pago");
    expect(transicaoPagamento("pendente", "pagar")).toBe("pago");
    expect(transicaoPagamento("pendente", "recusar")).toMatch(/motivo/);
    expect(transicaoPagamento("pendente", "recusar", "valor errado")).toBe("recusado");
    expect(transicaoPagamento("pago", "recusar", "x")).toMatch(/finalizada/);
  });
  it("permissões: passo Pagamento antes de liberar; perfis gerais solicitam; financeiro, supervisor e adm confirmam", () => {
    const carlos = us("equipe", "carlos");
    expect(podeSolicitarPagamento(carlos, { atendente_id: "carlos", etapa: "execucao" })).toBe(true);
    expect(podeSolicitarPagamento(carlos, { atendente_id: "carlos", etapa: "cancelado" })).toBe(false);
    expect(podeSolicitarPagamento(us("equipe", "marcos"), { atendente_id: "carlos", etapa: "liberado" })).toBe(true);
    expect(podeSolicitarPagamento(us("filial"), { atendente_id: "carlos", etapa: "liberado" })).toBe(false);
    expect(podeDecidirPagamento(us("financeiro"))).toBe(true);
    expect(podeDecidirPagamento(us("adm"))).toBe(true);
    expect(podeDecidirPagamento(carlos)).toBe(false);
    expect(podeVerPagamento(carlos)).toBe(true);
    expect(podeVerPagamento(us("filial"), { atendente_id: null, filial_id: "f1" })).toBe(false);
    expect(podeAbrirChamado(us("financeiro"), "f1")).toBe(true);
  });
});

import { calcularIndicadores, ehRepeticao } from "../lib/indicadores";
describe("indicadores do dashboard", () => {
  const agoraI = new Date("2026-06-30T12:00:00Z");
  const h = (horas: number) => new Date(agoraI.getTime() - horas * 3_600_000).toISOString();
  const v = (placa: string, filial: string) => ({ id: placa, placa, marca_id: null, modelo_id: null, ano: null, tipo_veiculo_id: null, filial_id: filial, km: null, motorista_id: null, situacao: "ativo" as const });
  const base = { filiais: [{ id: "f1", nome: "F1", cidade: "F1", uf: "", telefone: "", lat: null, lng: null, ativo: true }, { id: "f2", nome: "F2", cidade: "F2", uf: "", telefone: "", lat: null, lng: null, ativo: true }],
    usuarios: [], tipos_ocorrencia: [{ id: "o1", nome: "Pneu", ativo: true }] } as never;
  it("disponibilidade, índice de falha e repetibilidade", () => {
    const veiculos = [v("AAA1A11", "f1"), v("BBB1B11", "f1"), v("CCC1C11", "f2"), v("DDD1D11", "f2")];
    const chamados = [
      chamado({ id: "a", placa: "AAA1A11", filial_id: "f1", etapa: "encerrado", aberto_em: h(240), liberado_em: h(216), tipo_ocorrencia_id: "o1" }), // 24 h parado
      chamado({ id: "b", placa: "AAA1A11", filial_id: "f1", etapa: "execucao", aberto_em: h(24), tipo_ocorrencia_id: "o1" }), // repetição em 10 dias, parado agora
      chamado({ id: "c", placa: "CCC1C11", filial_id: "f2", etapa: "liberado", aberto_em: h(10), liberado_em: h(6), tipo_ocorrencia_id: "o1" }),
    ];
    const i = calcularIndicadores({ ...(base as object), veiculos, chamados } as never, { agora: agoraI, dias: 30 });
    expect(i.frota).toBe(4);
    expect(i.paradosAgora).toBe(1);
    expect(i.dispAgora).toBeCloseTo(0.75);
    expect(i.dispPeriodo).toBeCloseTo(1 - (24 + 24 + 4) / (4 * 720), 5);
    expect(i.chamadosPeriodo).toBe(3);
    expect(i.indiceFalha).toBeCloseTo(75);
    expect(i.repetidos).toBe(1);
    expect(i.repetibilidade).toBeCloseTo(1 / 3);
    expect(i.placasReincidentes).toBe(1);
    expect(i.maisQuebras[0]).toMatchObject({ nome: "AAA1A11", valor: 2, repetido: true });
    expect(i.dispFilial[0].id).toBe("f1");
    expect(ehRepeticao(chamados[0], chamados)).toBe(false);
    const soF2 = calcularIndicadores({ ...(base as object), veiculos, chamados } as never, { agora: agoraI, dias: 30, filial: "f2" });
    expect(soF2.frota).toBe(2);
    expect(soF2.chamadosPeriodo).toBe(1);
  });
  it("dados de exemplo têm histórico com repetição", () => {
    const i = calcularIndicadores(dadosDeExemplo(agora), { agora, dias: 90 });
    expect(i.chamadosPeriodo).toBeGreaterThan(40);
    expect(i.repetibilidade).toBeGreaterThan(0);
    expect(i.consultores[0].valor).toBeGreaterThan(0);
  });
});

import { pendenciaAbertura } from "./abertura";
import { carregarMatriz, complementoObrigatorio, GRUPOS_DEFEITO, ocorrenciaDoGrupo, rotuloComplemento, textoDefeito } from "./defeitos";
import { FILIAIS_PRINT } from "./filiais";
describe("abertura de O.S.", () => {
  const ok = () => true;
  const base = { placa: "ABC1D23", filial_id: "fi-recife", carga: "carregado" as const, tipo_ocorrencia_id: "to-1", descricao: "Pneu furado", km: "", lat: "", lng: "",
    grupo_defeito: "BOR", item_defeito: "Pneu dianteiro", falha_defeito: "Estourado", complemento_defeito: "1º eixo LE", complemento_obrigatorio: true };
  it("abre com tudo preenchido", () => expect(pendenciaAbertura(base, ok)).toBeNull());
  it("exige carregado ou vazio", () => expect(pendenciaAbertura({ ...base, carga: "" }, ok)).toMatch(/carregado ou vazio/));
  it("exige filial, ocorrência e descrição", () => {
    expect(pendenciaAbertura({ ...base, filial_id: "" }, ok)).toMatch(/filial/);
    expect(pendenciaAbertura({ ...base, tipo_ocorrencia_id: "" }, ok)).toMatch(/ocorrência/);
    expect(pendenciaAbertura({ ...base, descricao: " " }, ok)).toMatch(/Descreva/);
  });
  it("recusa placa inválida", () => expect(pendenciaAbertura({ ...base, placa: "AB12" }, ok)).toMatch(/Placa/));
  it("exige o defeito da Matriz e o complemento quando a falha pede", () => {
    expect(pendenciaAbertura({ ...base, falha_defeito: "" }, ok)).toMatch(/Matriz de Defeitos/);
    expect(pendenciaAbertura({ ...base, complemento_defeito: " " }, ok)).toMatch(/complemento/);
    expect(pendenciaAbertura({ ...base, complemento_defeito: "", complemento_obrigatorio: false }, ok)).toBeNull();
  });
  it("matriz de defeitos do painel antigo: grupos, códigos e tipo de ocorrência pelo grupo", async () => {
    const m = await carregarMatriz();
    for (const g of GRUPOS_DEFEITO) expect(Object.keys(m.matriz[g].sistemas).length).toBeGreaterThan(0);
    expect(m.matriz.BOR.sistemas.Pneu["Pneu dianteiro"][0]).toEqual(["Estourado", "Informar posição", "70.02"]);
    expect(rotuloComplemento("Informar posição")).toBe("Posição");
    expect(complementoObrigatorio("Livre texto")).toBe(false);
    const tipos = ["Socorro mecânico", "Socorro elétrico", "Pneu/borracharia", "Guincho", "Outros"].map((nome, i) => ({ id: `to-${i + 1}`, nome, ativo: true }));
    expect(ocorrenciaDoGrupo("MEC", tipos)).toBe("to-1");
    expect(ocorrenciaDoGrupo("ELE", tipos)).toBe("to-2");
    expect(ocorrenciaDoGrupo("BOR", tipos)).toBe("to-3");
    expect(ocorrenciaDoGrupo("FUN", tipos)).toBe("to-5");
    expect(textoDefeito({ grupo_defeito: "BOR", item_defeito: "Pneu dianteiro", falha_defeito: "Estourado", complemento_defeito: "LE" })).toBe("BOR › Pneu dianteiro › Estourado (LE)");
  });
  it("as 14 filiais fixas da Print, sem repetir", () => {
    expect(FILIAIS_PRINT).toHaveLength(14);
    expect(new Set(FILIAIS_PRINT.map((f) => f.nome)).size).toBe(14);
    expect(FILIAIS_PRINT.map((f) => f.nome)).not.toContain("Diversos");
  });
});
