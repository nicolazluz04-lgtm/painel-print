// Indicadores do dashboard: disponibilidade (frota, filial, placa, equipe), índice de falha,
// repetibilidade e rankings. Funções puras: recebem os dados já filtrados pela permissão de quem vê.
import type { Chamado, Dados, Usuario, Veiculo } from "../domain/tipos";

const H = 3_600_000;
export const JANELA_REPETICAO_DIAS = 30;

export interface Ranking { id: string; nome: string; valor: number; extra?: string; cor?: string; }
export interface Indicadores {
  dias: number;
  frota: number;
  paradosAgora: number;
  dispAgora: number;          // 0..1
  dispPeriodo: number;        // 0..1 (horas disponíveis / horas totais)
  chamadosPeriodo: number;
  indiceFalha: number;        // chamados por 100 veículos no período
  repetidos: number;
  repetibilidade: number;     // 0..1
  placasReincidentes: number;
  tempoMedioLiberarH: number | null;
  equipeTotal: number;
  equipeLivre: number;
  dispFilial: (Ranking & { frota: number; horas: number })[];
  dispPlaca: Ranking[];
  maisQuebras: (Ranking & { repetido: boolean })[];
  filiais: Ranking[];
  problemas: Ranking[];
  consultores: (Ranking & { ativos: number; mediaH: number | null })[];
  /** Um ponto por dia do período: chamados abertos e disponibilidade da frota no dia. */
  serie: { dia: string; rotulo: string; chamados: number; disp: number }[];
  /** Problemas: os 5 maiores + "Outros". */
  problemasFatias: Ranking[];
}

const ativo = (c: Chamado) => c.etapa !== "liberado" && c.etapa !== "encerrado" && c.etapa !== "cancelado";
const fimParada = (c: Chamado, agora: number) => Date.parse(c.liberado_em ?? c.encerrado_em ?? "") || (c.etapa === "cancelado" ? Date.parse(c.aberto_em) : agora);

/** Horas em que a placa ficou parada (chamado aberto até liberar) dentro da janela. */
function horasParado(cs: Chamado[], ini: number, fim: number) {
  return cs.reduce((s, c) => s + Math.max(0, Math.min(fimParada(c, fim), fim) - Math.max(Date.parse(c.aberto_em), ini)) / H, 0);
}

/** Chamado repetido: a mesma placa teve outro chamado nos 30 dias anteriores à abertura. */
export function ehRepeticao(c: Chamado, todos: Chamado[]) {
  const t = Date.parse(c.aberto_em);
  return todos.some((o) => o.id !== c.id && o.placa === c.placa && o.etapa !== "cancelado" && Date.parse(o.aberto_em) < t && t - Date.parse(o.aberto_em) <= JANELA_REPETICAO_DIAS * 86_400_000);
}

const top = <T extends { valor: number }>(l: T[], n: number) => l.filter((x) => x.valor > 0).sort((a, b) => b.valor - a.valor).slice(0, n);
function contar<K extends string>(l: Chamado[], chave: (c: Chamado) => K | null) {
  const m = new Map<K, number>();
  for (const c of l) { const k = chave(c); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
  return m;
}

export function calcularIndicadores(d: Pick<Dados, "chamados" | "veiculos" | "filiais" | "usuarios" | "tipos_ocorrencia">, opts: { agora: Date; dias: number; filial?: string; veiculos?: Veiculo[]; chamados?: Chamado[]; atendentes?: Usuario[] }): Indicadores {
  const fim = opts.agora.getTime(), ini = fim - opts.dias * 86_400_000, janelaH = opts.dias * 24;
  const porFilial = (fid: string | null | undefined) => !opts.filial || fid === opts.filial;
  const veiculos = (opts.veiculos ?? d.veiculos).filter((v) => v.situacao !== "inativo" && porFilial(v.filial_id));
  const todos = (opts.chamados ?? d.chamados).filter((c) => c.etapa !== "cancelado" && porFilial(c.filial_id));
  const naJanela = todos.filter((c) => Date.parse(c.aberto_em) <= fim && fimParada(c, fim) >= ini);
  const abertosNoPeriodo = todos.filter((c) => Date.parse(c.aberto_em) >= ini);
  const placasFrota = new Set(veiculos.map((v) => v.placa));
  const paradas = new Set(todos.filter(ativo).map((c) => c.placa));
  const frota = Math.max(placasFrota.size, 1);
  const paradosAgora = [...paradas].filter((p) => placasFrota.has(p)).length;
  const horasParadas = horasParado(naJanela.filter((c) => placasFrota.has(c.placa)), ini, fim);

  const repetidosL = abertosNoPeriodo.filter((c) => ehRepeticao(c, todos));
  const qtdPorPlaca = contar(abertosNoPeriodo, (c) => c.placa);
  const liberados = abertosNoPeriodo.filter((c) => c.liberado_em);
  const media = (l: Chamado[]) => (l.length ? l.reduce((s, c) => s + (Date.parse(c.liberado_em!) - Date.parse(c.aberto_em)) / H, 0) / l.length : null);

  const nomeFilial = (id: string) => d.filiais.find((f) => f.id === id)?.cidade || d.filiais.find((f) => f.id === id)?.nome || "—";
  const dispFilial = d.filiais.filter((f) => porFilial(f.id)).map((f) => {
    const vs = new Set(veiculos.filter((v) => v.filial_id === f.id).map((v) => v.placa));
    const hp = horasParado(naJanela.filter((c) => vs.has(c.placa)), ini, fim);
    return { id: f.id, nome: nomeFilial(f.id), frota: vs.size, horas: hp, valor: vs.size ? 1 - hp / (vs.size * janelaH) : 1, extra: `${Math.round(hp)} h paradas` };
  }).filter((x) => x.frota > 0).sort((a, b) => a.valor - b.valor);

  const dispPlaca = top([...placasFrota].map((p) => {
    const hp = horasParado(naJanela.filter((c) => c.placa === p), ini, fim);
    return { id: p, nome: p, valor: hp, extra: `${Math.round((1 - hp / janelaH) * 100)}% disponível` };
  }), 8);

  const atendentes = (opts.atendentes ?? d.usuarios.filter((u) => u.atendente && u.ativo));
  const consultores = atendentes.map((u) => {
    const meus = abertosNoPeriodo.filter((c) => c.atendente_id === u.id);
    return { id: u.id, nome: u.nome, cor: u.cor, valor: meus.length, ativos: todos.filter((c) => ativo(c) && c.atendente_id === u.id).length, mediaH: media(meus.filter((c) => c.liberado_em)) };
  }).sort((a, b) => b.valor - a.valor);

  const serie: Indicadores["serie"] = [];
  const placasArr = naJanela.filter((c) => placasFrota.has(c.placa));
  for (let k = opts.dias - 1; k >= 0; k--) {
    const f = fim - k * 86_400_000, i0 = f - 86_400_000;
    const dt = new Date(f);
    serie.push({
      dia: dt.toISOString().slice(0, 10), rotulo: dt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
      chamados: abertosNoPeriodo.filter((c) => { const t = Date.parse(c.aberto_em); return t > i0 && t <= f; }).length,
      disp: placasFrota.size ? 1 - horasParado(placasArr, i0, f) / (frota * 24) : 1,
    });
  }
  const probs = [...contar(abertosNoPeriodo, (c) => c.tipo_ocorrencia_id)].map(([id, n]) => ({ id, nome: d.tipos_ocorrencia.find((t) => t.id === id)?.nome ?? "—", valor: n })).sort((a, b) => b.valor - a.valor);
  const problemasFatias = probs.length > 6 ? [...probs.slice(0, 5), { id: "_outros", nome: "Outros tipos", valor: probs.slice(5).reduce((s, x) => s + x.valor, 0) }] : probs;

  return {
    serie, problemasFatias,
    dias: opts.dias, frota: placasFrota.size, paradosAgora,
    dispAgora: placasFrota.size ? 1 - paradosAgora / frota : 1,
    dispPeriodo: placasFrota.size ? 1 - horasParadas / (frota * janelaH) : 1,
    chamadosPeriodo: abertosNoPeriodo.length,
    indiceFalha: placasFrota.size ? (abertosNoPeriodo.length / frota) * 100 : 0,
    repetidos: repetidosL.length,
    repetibilidade: abertosNoPeriodo.length ? repetidosL.length / abertosNoPeriodo.length : 0,
    placasReincidentes: [...qtdPorPlaca.values()].filter((n) => n > 1).length,
    tempoMedioLiberarH: media(liberados),
    equipeTotal: atendentes.length,
    equipeLivre: consultores.filter((c) => c.ativos === 0).length,
    dispFilial, dispPlaca,
    maisQuebras: top([...qtdPorPlaca].map(([placa, n]) => ({ id: placa, nome: placa, valor: n, repetido: n > 1,
      extra: nomeFilial(todos.find((c) => c.placa === placa)?.filial_id ?? "") })), 8),
    filiais: top([...contar(abertosNoPeriodo, (c) => c.filial_id)].map(([id, n]) => ({ id, nome: nomeFilial(id), valor: n })), 6),
    problemas: top([...contar(abertosNoPeriodo, (c) => c.tipo_ocorrencia_id)].map(([id, n]) => ({ id, nome: d.tipos_ocorrencia.find((t) => t.id === id)?.nome ?? "—", valor: n })), 6),
    consultores,
  };
}
