// Relatório de fechamento: números do período escolhido e sugestões automáticas do que fazer.
// As sugestões são regras sobre os próprios dados (nada sai do sistema).
import { marcosDoChamado, NOME_TRECHO, prazoDaFase, type PrazosEtapa } from "../domain/campo";
import { analisarRecorrencia, type Recorrencia } from "../domain/recorrencia";
import type { Chamado, Dados } from "../domain/tipos";
import { fmtH, type Metas } from "./kpis";

export interface FiltrosFechamento { de: string; ate: string; filial: string; atendente: string; placa: string; ocorrencia: string }

export interface Linha { id: string; nome: string; qtd: number; liberados: number; mediaH: number | null; noPrazoPct: number | null; abertos: number }
export interface Fechamento {
  chamados: Chamado[]; abertos: number; liberados: number; cancelados: number; carregados: number;
  mediaLiberarH: number | null; noPrazoPct: number | null;
  trechos: { nome: string; mediaMin: number | null; prazo: number; acimaPct: number | null }[];
  pecaMediaMin: number | null; comPeca: number;
  porFilial: Linha[]; porAtendente: Linha[]; porOcorrencia: { nome: string; qtd: number; pct: number }[];
  recorrentes: Recorrencia[]; retrabalhos: number;
  sugestoes: { nivel: "alta" | "media" | "info" | "ok"; titulo: string; texto: string }[];
}

const media = (l: number[]) => (l.length ? l.reduce((s, x) => s + x, 0) / l.length : null);
const pct = (n: number, d: number) => (d ? (n / d) * 100 : null);
const p0 = (x: number | null) => (x == null ? "—" : `${Math.round(x)}%`);
const min = (x: number | null) => (x == null ? "—" : x < 60 ? `${Math.round(x)} min` : fmtH(x / 60));

export function calcularFechamento(d: Dados, f: FiltrosFechamento, metas: Metas, prazos: PrazosEtapa, visiveis: Chamado[]): Fechamento {
  const ini = Date.parse(`${f.de}T00:00:00`), fim = Date.parse(`${f.ate}T23:59:59`);
  const placa = f.placa.replace(/[^A-Z0-9]/gi, "").toUpperCase();
  const todos = visiveis.filter((c) => {
    const t = Date.parse(c.aberto_em);
    return t >= ini && t <= fim && (!f.filial || c.filial_id === f.filial) && (!f.atendente || (f.atendente === "_sem" ? !c.atendente_id : c.atendente_id === f.atendente))
      && (!placa || c.placa.includes(placa)) && (!f.ocorrencia || c.tipo_ocorrencia_id === f.ocorrencia);
  }).sort((a, b) => b.aberto_em.localeCompare(a.aberto_em));
  const validos = todos.filter((c) => c.etapa !== "cancelado");
  const lib = validos.filter((c) => c.liberado_em);
  const hLib = (c: Chamado) => (Date.parse(c.liberado_em!) - Date.parse(c.aberto_em)) / 3_600_000;
  const ats = new Map<string, Dados["atualizacoes"]>();
  for (const a of d.atualizacoes) { const l = ats.get(a.chamado_id); if (l) l.push(a); else ats.set(a.chamado_id, [a]); }
  const marcos = new Map(validos.map((c) => [c.id, marcosDoChamado(c, ats.get(c.id) ?? [], c.liberado_em ? Date.parse(c.liberado_em) : Date.now())]));

  const trechos = NOME_TRECHO.map((nome, k) => {
    const vals = validos.map((c) => marcos.get(c.id)!).filter((m) => m.em[k + 1] != null).map((m) => m.trechoMin[k]!).filter((x) => x != null);
    const prazo = prazoDaFase(prazos, k)!;
    return { nome, mediaMin: media(vals), prazo, acimaPct: pct(vals.filter((x) => x > prazo).length, vals.length) };
  });
  const pecas = validos.map((c) => marcos.get(c.id)!.pausaMin).filter((x) => x > 0);

  const agrupar = (chave: (c: Chamado) => string, nome: (id: string) => string): Linha[] => {
    const g = new Map<string, Chamado[]>();
    for (const c of validos) { const k = chave(c); g.set(k, [...(g.get(k) ?? []), c]); }
    return [...g].map(([id, l]) => {
      const lb = l.filter((c) => c.liberado_em);
      return { id, nome: nome(id), qtd: l.length, liberados: lb.length, abertos: l.length - lb.length, mediaH: media(lb.map(hLib)), noPrazoPct: pct(lb.filter((c) => hLib(c) <= metas.liberar_h).length, lb.length) };
    }).sort((a, b) => b.qtd - a.qtd);
  };
  const porFilial = agrupar((c) => c.filial_id ?? "", (id) => d.filiais.find((x) => x.id === id)?.nome ?? "Sem filial");
  const porAtendente = agrupar((c) => c.atendente_id ?? "_sem", (id) => d.usuarios.find((x) => x.id === id)?.nome ?? "Sem responsável");
  const oc = new Map<string, number>();
  for (const c of validos) oc.set(c.tipo_ocorrencia_id ?? "", (oc.get(c.tipo_ocorrencia_id ?? "") ?? 0) + 1);
  const porOcorrencia = [...oc].map(([id, qtd]) => ({ nome: d.tipos_ocorrencia.find((t) => t.id === id)?.nome ?? "—", qtd, pct: (qtd / (validos.length || 1)) * 100 })).sort((a, b) => b.qtd - a.qtd);

  const placas = [...new Set(validos.map((c) => c.placa))];
  const recorrentes = placas.map((p) => analisarRecorrencia(p, d.chamados, d.tipos_ocorrencia, fim)).filter((r): r is Recorrencia => !!r)
    .sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "alta" ? -1 : 1) || b.vezes90 - a.vezes90);
  const retrabalhos = validos.filter((c) => analisarRecorrencia(c.placa, d.chamados, d.tipos_ocorrencia, Date.parse(c.aberto_em), c)?.retornoDias != null).length;

  const r: Fechamento = {
    chamados: todos, abertos: validos.length - lib.length, liberados: lib.length, cancelados: todos.length - validos.length,
    carregados: validos.filter((c) => c.carga === "carregado").length,
    mediaLiberarH: media(lib.map(hLib)), noPrazoPct: pct(lib.filter((c) => hLib(c) <= metas.liberar_h).length, lib.length),
    trechos, pecaMediaMin: media(pecas), comPeca: pecas.length, porFilial, porAtendente, porOcorrencia, recorrentes, retrabalhos, sugestoes: [],
  };
  r.sugestoes = sugerir(r, d, metas, validos, marcos);
  return r;
}

function sugerir(r: Fechamento, d: Dados, metas: Metas, validos: Chamado[], marcos: Map<string, ReturnType<typeof marcosDoChamado>>): Fechamento["sugestoes"] {
  const s: Fechamento["sugestoes"] = [];
  if (!validos.length) return [{ nivel: "info", titulo: "Sem chamados no período", texto: "Mude o período ou os filtros para ver o fechamento." }];
  // 1. Onde o tempo se perde: o trecho mais acima do prazo e a filial que mais pesa nele.
  const pior = r.trechos.filter((t) => t.mediaMin != null).map((t, k) => ({ ...t, k, excesso: t.mediaMin! / t.prazo })).sort((a, b) => b.excesso - a.excesso)[0];
  if (pior && pior.excesso > 1) {
    const porFil = new Map<string, number[]>();
    for (const c of validos) { const m = marcos.get(c.id)!; const v = m.trechoMin[pior.k]; if (v != null && m.em[pior.k + 1] != null) porFil.set(c.filial_id ?? "", [...(porFil.get(c.filial_id ?? "") ?? []), v]); }
    const fil = [...porFil].map(([id, l]) => ({ id, m: media(l)! })).sort((a, b) => b.m - a.m)[0];
    const nomeFil = d.filiais.find((x) => x.id === fil?.id)?.nome;
    const acao = pior.k === 0 ? "acionar a viatura mais cedo (ligar a distribuição automática e ter plantão)" : pior.k === 1 ? "rever a rede de prestadores perto das rotas (base mais próxima, prestador reserva)"
      : pior.k === 2 ? "padronizar o diagnóstico no local (checklist do sintoma e scanner na viatura)" : "garantir peças e ferramentas na viatura (kit por sintoma) e prestador mais experiente";
    s.push({ nivel: "alta", titulo: `O atraso está no ${pior.nome.toLowerCase()}`,
      texto: `Média de ${min(pior.mediaMin)} contra prazo de ${min(pior.prazo)} (${p0(pior.acimaPct)} dos chamados acima).${nomeFil ? ` Pior filial: ${nomeFil} (${min(fil.m)}).` : ""} Sugestão: ${acao}.` });
  }
  // 2. SLA geral.
  if (r.noPrazoPct != null && r.noPrazoPct < metas.sla_pct) s.push({ nivel: "alta", titulo: `Liberados no prazo: ${p0(r.noPrazoPct)} (meta ${metas.sla_pct}%)`,
    texto: `Tempo médio até liberar ${fmtH(r.mediaLiberarH)} (meta ${fmtH(metas.liberar_h)}). Ataque primeiro o trecho mais lento acima e cobre atualização a cada etapa.` });
  // 3. Retrabalho e recorrência.
  if (r.retrabalhos) s.push({ nivel: "alta", titulo: `${r.retrabalhos} possível(is) retrabalho(s)`,
    texto: "Carro voltou até 7 dias depois de liberado. Cobre a garantia do prestador antes de pagar o novo atendimento e registre o prestador que fez o serviço anterior." });
  const altas = r.recorrentes.filter((x) => x.nivel === "alta");
  if (altas.length) s.push({ nivel: "media", titulo: `${altas.length} carro(s) com recorrência alta`,
    texto: `${altas.slice(0, 4).map((x) => x.placa).join(", ")}${altas.length > 4 ? "…" : ""}: tirar de rota para revisão preventiva na oficina; o socorro sozinho não resolve.` });
  // 4. Ocorrência que mais pesa.
  const top = r.porOcorrencia[0];
  if (top && top.pct >= 30 && validos.length >= 5) {
    const dica = /pneu|borrach/i.test(top.nome) ? "rever calibragem, rodízio e estoque de pneus nas bases" : /el[eé]tric/i.test(top.nome) ? "testar baterias e alternadores na preventiva"
      : /mec[aâ]n/i.test(top.nome) ? "reforçar a preventiva (filtros, arrefecimento, freios)" : "investigar a causa raiz com as filiais";
    s.push({ nivel: "media", titulo: `${top.nome} responde por ${Math.round(top.pct)}% dos chamados`, texto: `Ação preventiva: ${dica}.` });
  }
  // 5. Atendente: menor % no prazo (com pelo menos 3 liberados) e quem concentra a carga.
  const ats = r.porAtendente.filter((a) => a.id !== "_sem" && a.liberados >= 3 && a.noPrazoPct != null).sort((a, b) => a.noPrazoPct! - b.noPrazoPct!);
  if (ats.length >= 2 && ats[0].noPrazoPct! < metas.sla_pct) s.push({ nivel: "media", titulo: `${ats[0].nome}: ${p0(ats[0].noPrazoPct)} no prazo`,
    texto: `Abaixo dos colegas (melhor: ${ats[ats.length - 1].nome}, ${p0(ats[ats.length - 1].noPrazoPct)}). Acompanhar os atendimentos dele e redistribuir se estiver sobrecarregado.` });
  const sem = r.porAtendente.find((a) => a.id === "_sem");
  if (sem && sem.qtd) s.push({ nivel: "media", titulo: `${sem.qtd} chamado(s) sem responsável`, texto: "Ligue a distribuição automática em Configurações para nenhum chamado ficar sem dono." });
  // 6. Peças.
  if (r.comPeca && (r.pecaMediaMin ?? 0) >= 60) s.push({ nivel: "media", titulo: `${r.comPeca} atendimento(s) parados por peça (média ${min(r.pecaMediaMin)})`,
    texto: "Combinar com compras/almoxarifado um estoque mínimo das peças que mais faltaram e fornecedores 24 h por região." });
  // 7. Carga.
  const pc = pct(r.carregados, validos.length);
  if (pc != null && pc >= 40) s.push({ nivel: "info", titulo: `${Math.round(pc)}% dos veículos estavam carregados`, texto: "Priorize esses atendimentos na fila e avise o cliente da carga pela mensagem de etapa." });
  if (!s.length) s.push({ nivel: "ok", titulo: "Operação dentro das metas", texto: "Nenhum ponto de atenção no período. Mantenha a rotina de atualização por etapa." });
  return s;
}

/** Texto curto do fechamento para colar no WhatsApp/e-mail. */
export function textoFechamento(r: Fechamento, f: FiltrosFechamento, rotulo: string) {
  const dt = (x: string) => x.split("-").reverse().join("/");
  return [`*Fechamento SOS · ${dt(f.de)} a ${dt(f.ate)}*${rotulo ? ` (${rotulo})` : ""}`,
    `Chamados: ${r.chamados.length - r.cancelados} · liberados ${r.liberados} · em aberto ${r.abertos} · cancelados ${r.cancelados}`,
    `Tempo médio até liberar: ${fmtH(r.mediaLiberarH)} · no prazo: ${p0(r.noPrazoPct)}`,
    `Tempo por trecho: ${r.trechos.map((t) => `${t.nome} ${min(t.mediaMin)}`).join(" · ")}`,
    `Recorrentes: ${r.recorrentes.length} · possíveis retrabalhos: ${r.retrabalhos}`,
    "", "*O que fazer:*", ...r.sugestoes.map((x, i) => `${i + 1}. ${x.titulo}: ${x.texto}`)].join("\n");
}
export { min as fmtMin, p0 as fmtPct };
