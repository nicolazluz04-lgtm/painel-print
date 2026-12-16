// DADOS FICTÍCIOS — usados apenas no MODO DEMONSTRAÇÃO.
// Placas começam com "DEM", pessoas e telefones são inventados, e todas as posições têm fonte "demo"
// (aparecem marcadas como fictícias no mapa). Nenhum destes dados vai para o banco real.
import { CONFIG_PADRAO, type Atualizacao, type Chamado, type Custo, type Dados, type Desenho, type Etapa, type Pagamento, type Posicao, type Usuario, type Veiculo } from "../domain/tipos";
import { aplicarAtualizacao, type NovaAtualizacao } from "../domain/regras";

/** Gerador pseudoaleatório com semente: os dados de exemplo saem sempre iguais. */
function rng(seed: number) { return () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296); }

export const TIPOS_VEICULO: { id: string; nome: string; desenho: Desenho }[] = [
  { id: "tv-van", nome: "Van", desenho: "van" },
  { id: "tv-caminhao", nome: "Caminhão", desenho: "caminhao" },
  { id: "tv-cavalo", nome: "Cavalo mecânico", desenho: "cavalo" },
  { id: "tv-carreta", nome: "Carreta", desenho: "carreta" },
  { id: "tv-guincho", nome: "Guincho", desenho: "guincho" },
  { id: "tv-prancha", nome: "Prancha", desenho: "prancha" },
  { id: "tv-leve", nome: "Veículo leve", desenho: "leve" },
  { id: "tv-onibus", nome: "Ônibus", desenho: "onibus" },
];
export const TIPOS_OCORRENCIA = ["Socorro mecânico", "Socorro elétrico", "Pneu/borracharia", "Guincho", "Outros"].map((nome, i) => ({ id: `to-${i + 1}`, nome, ativo: true }));
export const CATEGORIAS_DESPESA = ["Peças", "Mão de obra", "Guincho", "Deslocamento", "Terceiros", "Outros"].map((nome, i) => ({ id: `cd-${i + 1}`, nome }));

export function dadosDeExemplo(agora = new Date()): Dados {
  const r = rng(42);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const t0 = agora.getTime();
  const minAtras = (m: number) => new Date(t0 - m * 60_000).toISOString();

  const filiais = [
    { id: "fi-cps", nome: "Filial Campinas (exemplo)", cidade: "Campinas", uf: "SP", telefone: "(19) 0000-0001", lat: -22.9056, lng: -47.0608, ativo: true },
    { id: "fi-sp", nome: "Filial São Paulo (exemplo)", cidade: "São Paulo", uf: "SP", telefone: "(11) 0000-0002", lat: -23.5505, lng: -46.6333, ativo: true },
    { id: "fi-cwb", nome: "Filial Curitiba (exemplo)", cidade: "Curitiba", uf: "PR", telefone: "(41) 0000-0003", lat: -25.4284, lng: -49.2733, ativo: true },
    { id: "fi-bh", nome: "Filial Belo Horizonte (exemplo)", cidade: "Belo Horizonte", uf: "MG", telefone: "(31) 0000-0004", lat: -19.9167, lng: -43.9345, ativo: true },
    { id: "fi-rp", nome: "Filial Ribeirão Preto (exemplo)", cidade: "Ribeirão Preto", uf: "SP", telefone: "(16) 0000-0005", lat: -21.1775, lng: -47.8103, ativo: true },
  ];

  const u = (id: string, nome: string, perfil: Usuario["perfil"], cor: string, atendente: boolean, filial_id: string | null = null): Usuario =>
    ({ id, nome, login: id.replace("us-", ""), email: `${id.replace("us-", "")}@exemplo.invalid`, perfil, cor, atendente, filial_id, telefone: "", ativo: true });
  const usuarios: Usuario[] = [
    u("us-ana", "Ana (Supervisora)", "supervisor", "#0f766e", false),
    u("us-carlos", "Carlos", "equipe", "#2563eb", true),
    u("us-marcos", "Marcos", "equipe", "#16a34a", true),
    u("us-andre", "André", "equipe", "#7c3aed", true),
    u("us-ricardo", "Ricardo", "equipe", "#ea580c", true),
    u("us-julia", "Júlia", "equipe", "#db2777", true),
    u("us-filial-cps", "Filial Campinas", "filial", "#64748b", false, "fi-cps"),
    u("us-bianca", "Bianca (Financeiro)", "financeiro", "#475569", false),
  ];
  const atendentes = usuarios.filter((x) => x.atendente);

  const nomesMot = ["João Exemplo", "Pedro Fictício", "Luiz Demonstração", "Rafael Teste", "Bruno Modelo", "Sérgio Amostra", "Tiago Exemplo", "Paulo Fictício", "Diego Teste", "Fábio Modelo", "Renato Amostra", "Márcio Exemplo"];
  const motoristas = nomesMot.map((nome, i) => ({ id: `mo-${i + 1}`, nome, telefone: `(00) 90000-${String(1000 + i)}`, filial_id: filiais[i % filiais.length].id, ativo: true }));

  const marcas = ["Mercedes-Benz", "Volvo", "Scania", "Volkswagen", "Iveco", "Fiat", "Renault"].map((nome, i) => ({ id: `ma-${i + 1}`, nome }));
  const modelos = [
    { id: "mod-1", marca_id: "ma-1", nome: "Sprinter", tipo_veiculo_id: "tv-van" },
    { id: "mod-2", marca_id: "ma-1", nome: "Atego 2430", tipo_veiculo_id: "tv-caminhao" },
    { id: "mod-3", marca_id: "ma-2", nome: "FH 540", tipo_veiculo_id: "tv-cavalo" },
    { id: "mod-4", marca_id: "ma-3", nome: "R 450", tipo_veiculo_id: "tv-cavalo" },
    { id: "mod-5", marca_id: "ma-4", nome: "Delivery 11.180", tipo_veiculo_id: "tv-caminhao" },
    { id: "mod-6", marca_id: "ma-5", nome: "Daily 35-150", tipo_veiculo_id: "tv-van" },
    { id: "mod-7", marca_id: "ma-6", nome: "Strada", tipo_veiculo_id: "tv-leve" },
    { id: "mod-8", marca_id: "ma-7", nome: "Master", tipo_veiculo_id: "tv-van" },
    { id: "mod-9", marca_id: "ma-1", nome: "O 500 RS", tipo_veiculo_id: "tv-onibus" },
    { id: "mod-10", marca_id: "ma-4", nome: "Constellation guincho", tipo_veiculo_id: "tv-guincho" },
    { id: "mod-11", marca_id: "ma-2", nome: "VM 330 prancha", tipo_veiculo_id: "tv-prancha" },
    { id: "mod-12", marca_id: "ma-3", nome: "Semirreboque baú", tipo_veiculo_id: "tv-carreta" },
  ];

  const veiculos: Veiculo[] = [];
  for (let i = 0; i < 36; i++) {
    const mod = modelos[i % modelos.length];
    const fil = filiais[i % filiais.length];
    const letra = "ABCDEFGHJK"[i % 10];
    veiculos.push({
      id: `ve-${i + 1}`, placa: `DEM${i % 10}${letra}${String(10 + i).slice(-2)}`, marca_id: mod.marca_id, modelo_id: mod.id,
      ano: 2015 + (i % 10), tipo_veiculo_id: mod.tipo_veiculo_id, filial_id: fil.id, km: 40_000 + Math.floor(r() * 600_000),
      motorista_id: motoristas[i % motoristas.length].id, situacao: i < 22 ? "manutencao" : "ativo", demo: true,
    });
  }

  const chamados: Chamado[] = [];
  const atualizacoes: Atualizacao[] = [];
  const posicoes: Posicao[] = [];
  const custos: Custo[] = [];
  const cfg = CONFIG_PADRAO;

  // Roteiros: [etapa final, minutos desde a abertura, minutos desde a última atualização válida, com responsável]
  const roteiros: [Etapa, number, number, boolean][] = [
    ["aberto", 8, 8, false], ["equipe_acionada", 22, 12, false], ["aberto", 41, 41, false],
    ["responsavel_atribuido", 35, 15, true], ["deslocamento", 70, 34, true], ["deslocamento", 95, 64, true],
    ["chegada", 120, 20, true], ["diagnostico", 160, 75, true], ["diagnostico", 210, 130, true],
    ["execucao", 180, 10, true], ["execucao", 260, 45, true], ["execucao", 300, 150, true],
    ["aguardando", 420, 25, true], ["aguardando", 600, 200, true], ["chegada", 55, 5, true],
    ["liberado", 240, 0, true], ["liberado", 330, 0, true], ["encerrado", 1500, 0, true],
    ["encerrado", 2900, 0, true], ["encerrado", 4300, 0, true], ["encerrado", 8600, 0, true], ["deslocamento", 28, 3, true],
  ];
  const sequencia: Etapa[] = ["equipe_acionada", "responsavel_atribuido", "deslocamento", "chegada", "diagnostico", "execucao", "aguardando", "liberado", "encerrado"];
  const textos: Partial<Record<Etapa, string>> = {
    equipe_acionada: "Equipe SOS acionada pela central.",
    deslocamento: "Saída da base com a viatura de apoio.",
    chegada: "Equipe chegou ao local do veículo.",
    diagnostico: "Diagnóstico: falha identificada, serviço possível no local.",
    execucao: "Iniciado o reparo.",
    aguardando: "Aguardando peça do fornecedor.",
    liberado: "Serviço concluído e veículo liberado para seguir viagem.",
    encerrado: "Chamado encerrado após conferência.",
  };
  const ocorr = TIPOS_OCORRENCIA.map((t) => t.id);
  const problemas = ["Veículo não dá partida.", "Pneu dianteiro estourado na rodovia.", "Superaquecimento do motor.", "Falha elétrica no painel.", "Vazamento de ar no sistema de freio.", "Embreagem patinando.", "Bateria descarregada.", "Quebra da mola do feixe."];
  const locais = ["Rod. Anhanguera, km 92 (exemplo)", "Rod. dos Bandeirantes, km 70 (exemplo)", "BR-116, km 105 (exemplo)", "Anel rodoviário (exemplo)", "Pátio do cliente (exemplo)", "Rod. Fernão Dias, km 500 (exemplo)"];

  roteiros.forEach(([etapaFinal, abertoHa, validaHa, temResp], i) => {
    const v = veiculos[i];
    const fil = filiais.find((f) => f.id === v.filial_id)!;
    const mot = motoristas.find((m) => m.id === v.motorista_id)!;
    const lat = (fil.lat ?? 0) + (r() - 0.5) * 1.4, lng = (fil.lng ?? 0) + (r() - 0.5) * 1.4;
    const resp = temResp ? atendentes[i % atendentes.length] : null;
    let c: Chamado = {
      id: `ch-${i + 1}`, numero: 1001 + i, veiculo_id: v.id, placa: v.placa, filial_id: v.filial_id, motorista_nome: mot.nome,
      motorista_telefone: mot.telefone, tipo_veiculo_id: v.tipo_veiculo_id, km: v.km, local_descricao: pick(locais), lat: +lat.toFixed(4), lng: +lng.toFixed(4),
      tipo_ocorrencia_id: ocorr[i % ocorr.length], descricao: problemas[i % problemas.length], aberto_em: minAtras(abertoHa),
      aberto_por: i % 3 === 0 ? "us-filial-cps" : "us-ana", atendente_id: null, prioridade: (["media", "alta", "urgente", "baixa"] as const)[i % 4],
      etapa: "aberto", ultima_valida_em: minAtras(abertoHa), espera_ate: null, espera_motivo: null, liberado_em: null, encerrado_em: null, demo: true,
    };
    atualizacoes.push({ id: `at-${i + 1}-0`, chamado_id: c.id, tipo: "etapa", etapa: "aberto", descricao: `Chamado aberto: ${c.descricao}`, usuario_id: c.aberto_por,
      usuario_nome: usuarios.find((x) => x.id === c.aberto_por)!.nome, criado_em: c.aberto_em, lat: c.lat, lng: c.lng, valida: true, corrige_id: null, espera_ate: null, atendente_id: null });

    const alvo = sequencia.indexOf(etapaFinal as never);
    const passos: NovaAtualizacao[] = [];
    for (let k = 0; k <= alvo; k++) {
      const e = sequencia[k];
      if (e === "aguardando" && etapaFinal !== "aguardando" && i % 2 === 0) continue;
      if (e === "responsavel_atribuido") { if (resp) passos.push({ tipo: "atribuicao", atendente_id: resp.id, descricao: `Responsável: ${resp.nome}` }); continue; }
      passos.push({ tipo: "etapa", etapa: e, descricao: textos[e] ?? "" });
    }
    if (etapaFinal === "aberto" && i === 2) passos.push({ tipo: "observacao", descricao: "Filial pediu prioridade por telefone." });
    // Distribui os horários entre a abertura e a última atualização válida.
    const fimValida = abertoHa - Math.max(0, abertoHa - validaHa);
    passos.forEach((p, k) => {
      const ha = passos.length === 1 ? validaHa : Math.round(abertoHa - ((k + 1) / passos.length) * (abertoHa - (etapaFinal === "liberado" || etapaFinal === "encerrado" ? Math.max(1, abertoHa * 0.05) : fimValida)));
      const quando = new Date(t0 - Math.max(validaHa, ha) * 60_000);
      const autor = p.tipo === "observacao" ? usuarios[6] : (resp ?? usuarios[0]);
      const { patch, valida, espera_ate } = aplicarAtualizacao(c, p, cfg, quando);
      c = { ...c, ...patch };
      atualizacoes.push({ id: `at-${i + 1}-${k + 1}`, chamado_id: c.id, tipo: p.tipo, etapa: p.etapa ?? null, descricao: p.descricao, usuario_id: autor.id, usuario_nome: autor.nome,
        criado_em: quando.toISOString(), lat: null, lng: null, valida, corrige_id: null, espera_ate, atendente_id: p.atendente_id ?? null });
    });
    if (etapaFinal === "aguardando" && i === 12) {
      // Exemplo de espera justificada em curso (relógio suspenso).
      const quando = new Date(t0 - 25 * 60_000);
      const p: NovaAtualizacao = { tipo: "justificativa", descricao: "Peça (compressor) chega às 18h — autorizado pelo cliente.", espera_ate: new Date(t0 + 90 * 60_000).toISOString() };
      const { patch, valida, espera_ate } = aplicarAtualizacao(c, p, cfg, quando);
      c = { ...c, ...patch };
      atualizacoes.push({ id: `at-${i + 1}-j`, chamado_id: c.id, tipo: "justificativa", etapa: null, descricao: p.descricao, usuario_id: resp!.id, usuario_nome: resp!.nome,
        criado_em: quando.toISOString(), lat: null, lng: null, valida, corrige_id: null, espera_ate, atendente_id: null });
    }
    chamados.push(c);
    if (c.etapa !== "encerrado") {
      posicoes.push({ id: `po-${i + 1}`, chamado_id: c.id, placa: c.placa, lat: c.lat!, lng: c.lng!, fonte: "demo",
        registrado_em: minAtras(Math.min(validaHa, 30) + 2), usuario_nome: "Exemplo (posição fictícia)" });
    }
    if (["execucao", "aguardando", "liberado", "encerrado"].includes(c.etapa)) {
      const n = 1 + (i % 3);
      for (let k = 0; k < n; k++) {
        const cat = CATEGORIAS_DESPESA[(i + k) % CATEGORIAS_DESPESA.length];
        custos.push({ id: `cu-${i + 1}-${k}`, chamado_id: c.id, categoria_id: cat.id, descricao: `${cat.nome} (exemplo)`, fornecedor: "Fornecedor Exemplo Ltda.",
          valor: Math.round(150 + r() * 2200), data: c.aberto_em.slice(0, 10), lancado_por: resp?.nome ?? "Ana (Supervisora)", criado_em: c.aberto_em });
      }
    }
  });

  // Histórico fictício dos últimos 90 dias (chamados já encerrados), para os indicadores do dashboard:
  // alguns veículos quebram mais de uma vez (repetibilidade) e algumas filiais e problemas se repetem mais.
  const historico: { vi: number; dias: number; horas: number; oc: number; at: number }[] = [];
  const reincidentes = [0, 0, 0, 5, 5, 7, 7, 7, 7, 12, 12, 3, 3];
  for (let k = 0; k < 42; k++) {
    const vi = k < reincidentes.length ? reincidentes[k] : 22 + Math.floor(r() * 14);
    historico.push({ vi, dias: 7 + Math.floor(r() * 83), horas: 2 + Math.floor(r() * (k % 5 === 0 ? 40 : 12)),
      oc: [0, 0, 0, 1, 1, 2, 3, 0, 4, 1][k % 10] % ocorr.length, at: [0, 0, 1, 0, 2, 3, 0, 1, 4, 0][k % 10] % atendentes.length });
  }
  historico.sort((a, b) => b.dias - a.dias).forEach((h, k) => {
    const v = veiculos[h.vi];
    const mot = motoristas.find((m) => m.id === v.motorista_id)!;
    const resp = atendentes[h.at];
    const aberto = minAtras(h.dias * 1440 + (k % 7) * 60);
    const liberado = new Date(Date.parse(aberto) + h.horas * 3_600_000).toISOString();
    const encerrado = new Date(Date.parse(liberado) + 3_600_000).toISOString();
    const id = `ch-h${k + 1}`;
    chamados.push({
      id, numero: 901 + k, veiculo_id: v.id, placa: v.placa, filial_id: v.filial_id, motorista_nome: mot.nome, motorista_telefone: mot.telefone,
      tipo_veiculo_id: v.tipo_veiculo_id, km: v.km, local_descricao: pick(locais), lat: null, lng: null, tipo_ocorrencia_id: ocorr[h.oc],
      descricao: problemas[(h.oc * 3 + k) % problemas.length], aberto_em: aberto, aberto_por: "us-ana", atendente_id: resp.id, prioridade: "media",
      etapa: "encerrado", ultima_valida_em: encerrado, espera_ate: null, espera_motivo: null, liberado_em: liberado, encerrado_em: encerrado, demo: true,
    });
    atualizacoes.push(
      { id: `at-h${k + 1}-0`, chamado_id: id, tipo: "etapa", etapa: "aberto", descricao: "Chamado aberto (histórico de exemplo).", usuario_id: "us-ana", usuario_nome: "Ana (Supervisora)",
        criado_em: aberto, lat: null, lng: null, valida: true, corrige_id: null, espera_ate: null, atendente_id: null },
      { id: `at-h${k + 1}-1`, chamado_id: id, tipo: "atribuicao", etapa: null, descricao: `Responsável: ${resp.nome}`, usuario_id: "us-ana", usuario_nome: "Ana (Supervisora)",
        criado_em: aberto, lat: null, lng: null, valida: true, corrige_id: null, espera_ate: null, atendente_id: resp.id },
      { id: `at-h${k + 1}-2`, chamado_id: id, tipo: "etapa", etapa: "liberado", descricao: textos.liberado!, usuario_id: resp.id, usuario_nome: resp.nome,
        criado_em: liberado, lat: null, lng: null, valida: true, corrige_id: null, espera_ate: null, atendente_id: null },
      { id: `at-h${k + 1}-3`, chamado_id: id, tipo: "etapa", etapa: "encerrado", descricao: textos.encerrado!, usuario_id: "us-ana", usuario_nome: "Ana (Supervisora)",
        criado_em: encerrado, lat: null, lng: null, valida: true, corrige_id: null, espera_ate: null, atendente_id: null },
    );
  });

  // Reincidência: alguns veículos com reportes anteriores.
  const reportes = [0, 0, 3, 5, 5, 5].map((vi, k) => ({
    id: `re-${k + 1}`, veiculo_id: veiculos[vi].id, placa: veiculos[vi].placa, usuario_id: "us-filial-cps", usuario_nome: "Filial Campinas",
    criado_em: minAtras(60 * 24 * (5 + k * 7)), tipo_ocorrencia_id: ocorr[k % ocorr.length], descricao: `Reporte anterior (exemplo): ${problemas[(k + 3) % problemas.length]}`,
    campos: [{ nome: "Ponto de parada", valor: "Posto de exemplo" }], chamado_id: null,
  }));

  // Solicitações de pagamento fictícias para os veículos já liberados/encerrados.
  const prestadores = [
    { nome: "Auto Socorro Exemplo Ltda.", doc: "00.000.000/0001-00", pix: ["cnpj", "00.000.000/0001-00"] },
    { nome: "Borracharia Fictícia ME", doc: "11.111.111/0001-11", pix: ["email", "financeiro@borracharia.exemplo.invalid"] },
    { nome: "Mecânica Teste do Km 90", doc: "22.222.222/0001-22", pix: ["aleatoria", "exemplo-0000-chave-aleatoria"] },
    { nome: "Guincho Amostra", doc: "000.000.000-00", pix: ["cpf", "000.000.000-00"] },
  ] as const;
  const status: Pagamento["status"][] = ["pendente", "pendente", "pago", "aprovado", "pago", "recusado"];
  const pagamentos: Pagamento[] = chamados.filter((c) => c.etapa === "liberado" || c.etapa === "encerrado").slice(0, status.length).map((c, k) => {
    const pr = prestadores[k % prestadores.length];
    const st = status[k];
    const faturado = k % 3 === 1;
    const resp = usuarios.find((x) => x.id === c.atendente_id);
    const criado = new Date(Date.parse(c.liberado_em ?? c.aberto_em) + 20 * 60_000).toISOString();
    return {
      id: `pg-${k + 1}`, numero: 501 + k, chamado_id: c.id, placa: c.placa, solicitante_id: resp?.id ?? "us-ana", solicitante_nome: resp?.nome ?? "Ana (Supervisora)",
      criado_em: criado, prestador_nome: pr.nome, prestador_documento: pr.doc, prestador_telefone: "(00) 00000-0000",
      servico: ["Guincho até a oficina", "Troca de pneu na estrada", "Reparo no sistema de ar", "Socorro elétrico"][k % 4] + " (exemplo)",
      valor: [850, 320, 1890.5, 460, 1240, 2750][k], categoria_id: CATEGORIAS_DESPESA[k % CATEGORIAS_DESPESA.length].id,
      faturado, pix_tipo: faturado ? null : pr.pix[0], pix_chave: faturado ? "" : pr.pix[1],
      vencimento: faturado ? new Date(Date.parse(criado) + 15 * 86_400_000).toISOString().slice(0, 10) : null,
      nota_fiscal: faturado || st === "pago" ? `NF ${1200 + k} (exemplo)` : "", pedido_compra: k % 2 === 0 ? `PC-2026-${String(80 + k).padStart(4, "0")}` : "",
      observacao: k === 0 ? "Prestador pediu pagamento ainda hoje." : "", status: st,
      decidido_por: st === "pendente" ? null : "Bianca (Financeiro)", decidido_em: st === "pendente" ? null : new Date(Date.parse(criado) + 3_600_000).toISOString(),
      motivo: st === "recusado" ? "Valor diferente do orçamento aprovado — reenviar com a nota correta." : "",
      pago_em: st === "pago" ? new Date(Date.parse(criado) + 7_200_000).toISOString() : null, custo_id: null, demo: true,
    };
  });

  return {
    pagamentos,
    usuarios, filiais, motoristas, marcas, modelos, tipos_veiculo: TIPOS_VEICULO, veiculos,
    tipos_ocorrencia: TIPOS_OCORRENCIA, categorias_despesa: CATEGORIAS_DESPESA,
    responsaveis: filiais.map((f, i) => ({ id: `rs-${i + 1}`, nome: `Gestor ${f.cidade} (exemplo)`, cargo: "Gerente de filial", telefone: f.telefone, email: `gestor${i + 1}@exemplo.invalid`, filial_id: f.id })),
    chamados, atualizacoes, anexos: [], reportes, custos, posicoes, notificacoes: [], auditoria: [], config: { ...CONFIG_PADRAO },
  };
}
