// Cálculos dos relatórios (item 12). Funções puras, testadas em relatorios.test.ts.
import type { Chamado, Custo, Dados, Reporte } from "../domain/tipos";

export interface FiltroRelatorio { de: string; ate: string; filial: string; atendente: string; ocorrencia: string; placa: string; }

export interface LinhaGrupo { chave: string; nome: string; chamados: number; finalizados: number; tempoMedioMin: number | null; custo: number; cor?: string; }

/** Tempo de atendimento: da abertura até a liberação (ou o encerramento). */
export function tempoAtendimentoMin(c: Chamado): number | null {
  const fim = c.liberado_em ?? c.encerrado_em;
  if (!fim || c.etapa === "cancelado") return null;
  return Math.max(0, Math.round((Date.parse(fim) - Date.parse(c.aberto_em)) / 60000));
}

export function filtrarChamados(chamados: Chamado[], f: FiltroRelatorio) {
  const de = f.de ? Date.parse(f.de + "T00:00:00") : -Infinity, ate = f.ate ? Date.parse(f.ate + "T23:59:59") : Infinity;
  return chamados.filter((c) => {
    const t = Date.parse(c.aberto_em);
    return t >= de && t <= ate && (!f.filial || c.filial_id === f.filial) && (!f.atendente || c.atendente_id === f.atendente)
      && (!f.ocorrencia || c.tipo_ocorrencia_id === f.ocorrencia) && (!f.placa || c.placa.includes(f.placa));
  });
}

export function agrupar(chamados: Chamado[], custos: Custo[], chaveDe: (c: Chamado) => string | null, nomeDe: (k: string) => string, corDe?: (k: string) => string | undefined): LinhaGrupo[] {
  const custoPorChamado = new Map<string, number>();
  for (const x of custos) custoPorChamado.set(x.chamado_id, (custoPorChamado.get(x.chamado_id) ?? 0) + x.valor);
  const g = new Map<string, { n: number; fin: number; tempos: number[]; custo: number }>();
  for (const c of chamados) {
    const k = chaveDe(c) ?? "_";
    const a = g.get(k) ?? { n: 0, fin: 0, tempos: [], custo: 0 };
    a.n++;
    if (c.etapa === "liberado" || c.etapa === "encerrado") a.fin++;
    const t = tempoAtendimentoMin(c);
    if (t != null) a.tempos.push(t);
    a.custo += custoPorChamado.get(c.id) ?? 0;
    g.set(k, a);
  }
  return [...g.entries()].map(([k, a]) => ({
    chave: k, nome: k === "_" ? "(não informado)" : nomeDe(k), chamados: a.n, finalizados: a.fin, cor: corDe?.(k),
    tempoMedioMin: a.tempos.length ? Math.round(a.tempos.reduce((s, x) => s + x, 0) / a.tempos.length) : null, custo: Math.round(a.custo * 100) / 100,
  })).sort((a, b) => b.chamados - a.chamados || b.custo - a.custo);
}

export interface Reincidencia { placa: string; chamados: number; reportes: number; total: number; ultima: string; }
export function reincidencias(chamados: Chamado[], reportes: Reporte[], minimo = 2): Reincidencia[] {
  const m = new Map<string, Reincidencia>();
  const add = (placa: string, quando: string, tipo: "chamados" | "reportes") => {
    const r = m.get(placa) ?? { placa, chamados: 0, reportes: 0, total: 0, ultima: quando };
    r[tipo]++; r.total++; if (quando > r.ultima) r.ultima = quando;
    m.set(placa, r);
  };
  chamados.forEach((c) => add(c.placa, c.aberto_em, "chamados"));
  reportes.forEach((r) => add(r.placa, r.criado_em, "reportes"));
  return [...m.values()].filter((r) => r.total >= minimo).sort((a, b) => b.total - a.total || b.ultima.localeCompare(a.ultima));
}

export function montarRelatorio(d: Dados, f: FiltroRelatorio) {
  const chamados = filtrarChamados(d.chamados, f);
  const ids = new Set(chamados.map((c) => c.id));
  const custos = d.custos.filter((x) => ids.has(x.chamado_id));
  const nome = <T extends { id: string; nome: string }>(lista: T[]) => (k: string) => lista.find((x) => x.id === k)?.nome ?? k;
  const tempos = chamados.map(tempoAtendimentoMin).filter((t): t is number => t != null);
  const custoTotal = custos.reduce((s, x) => s + x.valor, 0);
  const porCategoria = new Map<string, number>();
  custos.forEach((x) => porCategoria.set(x.categoria_id ?? "_", (porCategoria.get(x.categoria_id ?? "_") ?? 0) + x.valor));
  const reportes = d.reportes.filter((r) => {
    const t = Date.parse(r.criado_em);
    return (!f.de || t >= Date.parse(f.de + "T00:00:00")) && (!f.ate || t <= Date.parse(f.ate + "T23:59:59")) && (!f.placa || r.placa.includes(f.placa));
  });
  return {
    chamados, custos,
    resumo: {
      chamados: chamados.length,
      finalizados: chamados.filter((c) => c.etapa === "liberado" || c.etapa === "encerrado").length,
      tempoMedioMin: tempos.length ? Math.round(tempos.reduce((s, x) => s + x, 0) / tempos.length) : null,
      custoTotal: Math.round(custoTotal * 100) / 100,
      custoMedio: chamados.length ? Math.round((custoTotal / chamados.length) * 100) / 100 : 0,
    },
    porFilial: agrupar(chamados, custos, (c) => c.filial_id, nome(d.filiais)),
    porAtendente: agrupar(chamados, custos, (c) => c.atendente_id, nome(d.usuarios), (k) => d.usuarios.find((u) => u.id === k)?.cor),
    porOcorrencia: agrupar(chamados, custos, (c) => c.tipo_ocorrencia_id, nome(d.tipos_ocorrencia)),
    porVeiculo: agrupar(chamados, custos, (c) => c.placa, (k) => k),
    porCategoria: [...porCategoria.entries()].map(([k, v]) => ({ nome: k === "_" ? "(sem categoria)" : nome(d.categorias_despesa)(k), valor: Math.round(v * 100) / 100 })).sort((a, b) => b.valor - a.valor),
    reincidencia: reincidencias(chamados, reportes),
  };
}
