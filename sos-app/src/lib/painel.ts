// Números do Dashboard que não estão em indicadores.ts: tempo por etapa, ocorrências (Pareto),
// filiais e placas reincidentes. Só acompanhamento (sem valores financeiros).
// Funções puras: recebem os chamados já filtrados (permissão, filial e atendente).
import { ordemEtapa } from "../domain/regras";
import type { Chamado, Dados } from "../domain/tipos";

const H = 3_600_000;

export interface EtapaTempo { id: string; nome: string; horas: number; }
export interface ItemPareto { id: string; nome: string; valor: number; acumulado: number; }
export interface Reincidente { placa: string; qtd: number; ultimoDefeito: string; filial: string; ultimoEm: string; }
export interface ResumoPainel {
  tempoEtapas: EtapaTempo[];
  /** Quantos chamados liberados entraram no cálculo do tempo por etapa. */
  baseEtapas: number;
  pareto: ItemPareto[];
  filiais: { id: string; nome: string; valor: number }[];
  reincidentes: Reincidente[];
}

/** Média móvel simples de n dias (usa os dias disponíveis no início da série). */
export function mediaMovel(valores: number[], n = 7) {
  return valores.map((_, i) => {
    const janela = valores.slice(Math.max(0, i - n + 1), i + 1);
    return janela.reduce((s, v) => s + v, 0) / janela.length;
  });
}

/** Variação relativa (0,12 = +12%); null quando não há base de comparação. */
export function variacao(atual: number | null, anterior: number | null) {
  if (atual == null || anterior == null || anterior === 0) return null;
  return (atual - anterior) / anterior;
}

export function resumirPainel(
  d: Pick<Dados, "atualizacoes" | "filiais" | "tipos_ocorrencia">,
  opts: { agora: Date; dias: number; chamados: Chamado[] },
): ResumoPainel {
  const fim = opts.agora.getTime(), ini = fim - opts.dias * 86_400_000;
  const validos = opts.chamados.filter((c) => c.etapa !== "cancelado");
  const ids = new Set(validos.map((c) => c.id));
  const doPeriodo = validos.filter((c) => Date.parse(c.aberto_em) >= ini && Date.parse(c.aberto_em) <= fim);

  // Tempo por etapa (média dos chamados liberados abertos no período).
  const etapasPorChamado = new Map<string, { em: number; ordem: number }[]>();
  for (const a of d.atualizacoes) {
    if (a.tipo !== "etapa" || !a.etapa || !ids.has(a.chamado_id)) continue;
    const l = etapasPorChamado.get(a.chamado_id) ?? [];
    l.push({ em: Date.parse(a.criado_em), ordem: ordemEtapa(a.etapa) });
    etapasPorChamado.set(a.chamado_id, l);
  }
  const soma = { aberto: 0, prestador: 0, servico: 0 };
  const liberados = doPeriodo.filter((c) => c.liberado_em);
  for (const c of liberados) {
    const t0 = Date.parse(c.aberto_em), tL = Date.parse(c.liberado_em!);
    const ev = etapasPorChamado.get(c.id) ?? [];
    const primeira = (o: number) => { const l = ev.filter((e) => e.ordem >= o && e.em >= t0 && e.em <= tL).map((e) => e.em); return l.length ? Math.min(...l) : null; };
    const tS = primeira(ordemEtapa("diagnostico")) ?? tL;
    const tP = Math.min(primeira(ordemEtapa("deslocamento")) ?? tS, tS);
    soma.aberto += Math.max(0, tP - t0);
    soma.prestador += Math.max(0, tS - tP);
    soma.servico += Math.max(0, tL - tS);
  }
  const n = liberados.length || 1;
  const tempoEtapas: EtapaTempo[] = [
    { id: "aberto", nome: "Aberto até acionar", horas: soma.aberto / n / H },
    { id: "prestador", nome: "Aguardando prestador", horas: soma.prestador / n / H },
    { id: "servico", nome: "Em serviço", horas: soma.servico / n / H },
  ];

  // Ocorrências em ordem decrescente com o % acumulado (Pareto): 7 maiores + "Outros".
  const nomeTipo = (id: string | null) => d.tipos_ocorrencia.find((t) => t.id === id)?.nome ?? "Sem tipo";
  const porTipo = new Map<string, number>();
  for (const c of doPeriodo) { const k = c.tipo_ocorrencia_id ?? "_sem"; porTipo.set(k, (porTipo.get(k) ?? 0) + 1); }
  let tipos = [...porTipo].map(([id, valor]) => ({ id, nome: id === "_sem" ? "Sem tipo" : nomeTipo(id), valor })).sort((a, b) => b.valor - a.valor);
  if (tipos.length > 8) tipos = [...tipos.slice(0, 7), { id: "_outros", nome: "Outros", valor: tipos.slice(7).reduce((s, x) => s + x.valor, 0) }];
  let acc = 0;
  const pareto = tipos.map((t) => { acc += t.valor; return { ...t, acumulado: doPeriodo.length ? acc / doPeriodo.length : 0 }; });

  const nomeFilial = (id: string | null) => d.filiais.find((x) => x.id === id)?.nome || "Sem filial";
  const porFilial = new Map<string, number>();
  for (const c of doPeriodo) { const k = c.filial_id ?? "_sem"; porFilial.set(k, (porFilial.get(k) ?? 0) + 1); }
  const filiais = [...porFilial].map(([id, valor]) => ({ id, nome: id === "_sem" ? "Sem filial" : nomeFilial(id), valor })).sort((a, b) => b.valor - a.valor);

  // Placas com 2 ou mais chamados no período.
  const porPlaca = new Map<string, Chamado[]>();
  for (const c of doPeriodo) porPlaca.set(c.placa, [...(porPlaca.get(c.placa) ?? []), c]);
  const reincidentes = [...porPlaca].filter(([, l]) => l.length > 1).map(([placa, l]) => {
    const ultimo = [...l].sort((a, b) => b.aberto_em.localeCompare(a.aberto_em))[0];
    return {
      placa, qtd: l.length,
      ultimoDefeito: ultimo.falha_defeito || ultimo.sistema_defeito || nomeTipo(ultimo.tipo_ocorrencia_id),
      filial: nomeFilial(ultimo.filial_id), ultimoEm: ultimo.aberto_em,
    };
  }).sort((a, b) => b.qtd - a.qtd || b.ultimoEm.localeCompare(a.ultimoEm)).slice(0, 10);

  return {
    tempoEtapas, baseEtapas: liberados.length, pareto, filiais, reincidentes,
  };
}
