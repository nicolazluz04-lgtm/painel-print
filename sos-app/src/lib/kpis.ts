// KPIs de operação de SOS de frota, com meta e semáforo automático, e as sugestões automáticas do Dashboard.
// Funções puras: recebem os chamados já filtrados pela permissão de quem vê (e pelos filtros da tela).
import { ordemEtapa } from "../domain/regras";
import type { Atualizacao, Chamado, Config, Dados, Usuario } from "../domain/tipos";
import type { Indicadores } from "./indicadores";
import type { ResumoPainel } from "./painel";

const H = 3_600_000, MIN = 60_000;

/** Metas da operação (editáveis em Configurações). */
export interface Metas {
  resposta_min: number;       // abertura → equipe acionada/responsável (min)
  chegada_h: number;          // abertura → atendimento no local (h)
  liberar_h: number;          // abertura → veículo liberado (h)
  sla_pct: number;            // % liberados dentro de liberar_h
  reincidencia_pct: number;   // % chamados repetidos (mesma placa em 30 dias)
  disponibilidade_pct: number;
  criticos_pct: number;       // % chamados que ficaram críticos (sem atualização) em algum momento
}
export const METAS_PADRAO: Metas = { resposta_min: 15, chegada_h: 2, liberar_h: 6, sla_pct: 85, reincidencia_pct: 10, disponibilidade_pct: 98, criticos_pct: 5 };
export const metasDe = (c: Pick<Config, "metas">): Metas => ({ ...METAS_PADRAO, ...(c.metas ?? {}) });

export type Farol = "verde" | "amarelo" | "vermelho" | "neutro";
/** Semáforo: verde dentro da meta; amarelo até 25% (ou 5 pontos) fora; vermelho além disso. */
export function farol(valor: number | null, meta: number, menorMelhor: boolean, pontos = false): Farol {
  if (valor == null || !Number.isFinite(valor)) return "neutro";
  if (menorMelhor ? valor <= meta : valor >= meta) return "verde";
  const folga = pontos ? 5 : meta * 0.25;
  return (menorMelhor ? valor <= meta + folga : valor >= meta - folga) ? "amarelo" : "vermelho";
}

export interface TemposOperacao {
  respostaMin: number | null; baseResposta: number;
  chegadaH: number | null; baseChegada: number;
  liberarH: number | null; baseLiberar: number;
  slaPct: number | null;
  criticosPct: number | null; ficaramCriticos: number; baseCriticos: number;
}

const media = (l: number[]) => (l.length ? l.reduce((s, x) => s + x, 0) / l.length : null);
/** Atualizações que contam como andamento (as mesmas que zeram o relógio). */
const valida = (a: Atualizacao) => a.tipo === "etapa" || a.tipo === "operacional" || a.tipo === "justificativa" || (a.tipo === "atribuicao" && !!a.atendente_id);

export function temposOperacao(atualizacoes: Atualizacao[], chamados: Chamado[], opts: { agora: Date; dias: number; metas: Metas; limiteCriticoMin: number }): TemposOperacao {
  const fim = opts.agora.getTime(), ini = fim - opts.dias * 86_400_000;
  const doPeriodo = chamados.filter((c) => c.etapa !== "cancelado" && Date.parse(c.aberto_em) >= ini && Date.parse(c.aberto_em) <= fim);
  const ids = new Set(doPeriodo.map((c) => c.id));
  const porChamado = new Map<string, Atualizacao[]>();
  for (const a of atualizacoes) if (ids.has(a.chamado_id)) porChamado.set(a.chamado_id, [...(porChamado.get(a.chamado_id) ?? []), a]);

  const resp: number[] = [], cheg: number[] = [], lib: number[] = [];
  let noPrazo = 0, criticos = 0;
  for (const c of doPeriodo) {
    const t0 = Date.parse(c.aberto_em);
    const ev = (porChamado.get(c.id) ?? []).map((a) => ({ a, t: Date.parse(a.criado_em) })).filter((x) => x.t >= t0).sort((x, y) => x.t - y.t);
    const primeira = (ok: (a: Atualizacao) => boolean) => ev.find((x) => ok(x.a))?.t ?? null;
    const tResp = primeira((a) => (a.tipo === "etapa" && !!a.etapa && ordemEtapa(a.etapa) >= ordemEtapa("equipe_acionada")) || (a.tipo === "atribuicao" && !!a.atendente_id));
    if (tResp != null) resp.push((tResp - t0) / MIN);
    const tCheg = primeira((a) => a.tipo === "etapa" && !!a.etapa && a.etapa !== "cancelado" && ordemEtapa(a.etapa) >= ordemEtapa("chegada"));
    if (tCheg != null) cheg.push((tCheg - t0) / H);
    if (c.liberado_em) {
      const h = (Date.parse(c.liberado_em) - t0) / H;
      lib.push(h);
      if (h <= opts.metas.liberar_h) noPrazo++;
    }
    // Ficou crítico: algum intervalo sem andamento maior que o limite (da abertura até liberar ou até agora).
    const fimC = Date.parse(c.liberado_em ?? c.encerrado_em ?? "") || fim;
    let ultimo = t0, critico = false;
    for (const x of ev) { if (x.t > fimC) break; if (!valida(x.a)) continue; if (x.t - ultimo > opts.limiteCriticoMin * MIN) critico = true; ultimo = x.t; }
    if (fimC - ultimo > opts.limiteCriticoMin * MIN) critico = true;
    if (critico) criticos++;
  }
  return {
    respostaMin: media(resp), baseResposta: resp.length,
    chegadaH: media(cheg), baseChegada: cheg.length,
    liberarH: media(lib), baseLiberar: lib.length,
    slaPct: lib.length ? (noPrazo / lib.length) * 100 : null,
    criticosPct: doPeriodo.length ? (criticos / doPeriodo.length) * 100 : null, ficaramCriticos: criticos, baseCriticos: doPeriodo.length,
  };
}

// ── Sugestões automáticas ──────────────────────────────────────────────────
export type AcaoSugestao =
  | { tipo: "atendimento"; filtro: Record<string, string> }
  | { tipo: "distribuir"; chamados: string[]; atendente: string }
  | { tipo: "placa"; placa: string };
export interface Sugestao { id: string; nivel: "alta" | "media" | "info" | "ok"; titulo: string; texto: string; acao?: AcaoSugestao & { rotulo: string } }

/** Atendente ativo com menos chamados em andamento (empate: o que pegou o chamado há mais tempo). */
export function atendenteMenosCarregado(usuarios: Usuario[], chamados: Chamado[]): Usuario | null {
  const ativos = chamados.filter((c) => !["liberado", "encerrado", "cancelado"].includes(c.etapa));
  const at = usuarios.filter((u) => u.atendente && u.ativo && u.perfil !== "filial");
  if (!at.length) return null;
  const carga = (u: Usuario) => ativos.filter((c) => c.atendente_id === u.id).length;
  const ultimo = (u: Usuario) => Math.max(0, ...chamados.filter((c) => c.atendente_id === u.id).map((c) => Date.parse(c.aberto_em)));
  return [...at].sort((a, b) => carga(a) - carga(b) || ultimo(a) - ultimo(b))[0];
}

export interface EntradaSugestoes {
  agora: Date; dias: number; metas: Metas; limiteCriticoMin: number; limiteAtencaoMin: number;
  chamados: Chamado[]; anteriores: Chamado[]; criticos: Chamado[];
  usuarios: Usuario[]; tiposOcorrencia: Dados["tipos_ocorrencia"];
  ind: Indicadores; tempos: TemposOperacao; res: ResumoPainel; podeAtribuir: boolean; podeConfigurar?: boolean;
}

export function gerarSugestoes(e: EntradaSugestoes): Sugestao[] {
  const out: Sugestao[] = [];
  const agora = e.agora.getTime();
  const ativos = e.chamados.filter((c) => !["liberado", "encerrado", "cancelado"].includes(c.etapa));
  const placas = (l: Chamado[]) => l.slice(0, 4).map((c) => c.placa).join(", ") + (l.length > 4 ? ` e mais ${l.length - 4}` : "");

  if (e.criticos.length) out.push({ id: "criticos", nivel: "alta", titulo: `${e.criticos.length} chamado(s) crítico(s)`,
    texto: `Sem atualização há mais de ${e.limiteCriticoMin} min (${placas(e.criticos)}). Cobrar andamento do responsável.`,
    acao: { tipo: "atendimento", filtro: { nivel: "critico" }, rotulo: "Ver no Atendimento" } });

  const semResp = ativos.filter((c) => !c.atendente_id);
  if (semResp.length) {
    const quem = atendenteMenosCarregado(e.usuarios, e.chamados);
    out.push({ id: "sem-resp", nivel: "alta", titulo: `${semResp.length} chamado(s) sem responsável`,
      texto: quem ? `Sugestão: distribuir para ${quem.nome}, que tem menos chamados em andamento.` : "Cadastre atendentes ativos para distribuir.",
      acao: quem && e.podeAtribuir ? { tipo: "distribuir", chamados: semResp.map((c) => c.id), atendente: quem.id, rotulo: `Atribuir a ${quem.nome.split(" ")[0]}` } : undefined });
  }

  const carregados = ativos.filter((c) => c.carga === "carregado");
  if (carregados.length) out.push({ id: "carregados", nivel: "alta", titulo: `${carregados.length} veículo(s) carregado(s) parado(s)`,
    texto: `Carga em risco: priorize ${placas(carregados)}.`, acao: { tipo: "atendimento", filtro: {}, rotulo: "Abrir Atendimento" } });

  const t = e.tempos;
  if (t.liberarH != null && t.liberarH > e.metas.liberar_h) {
    const gargalo = [...e.res.tempoEtapas].sort((a, b) => b.horas - a.horas)[0];
    out.push({ id: "mttr", nivel: "media", titulo: `Tempo até liberar acima da meta`,
      texto: `${fmtH(t.liberarH)} em média (meta ${fmtH(e.metas.liberar_h)}).${gargalo && gargalo.horas > 0 ? ` A maior parte fica em "${gargalo.nome}" (${fmtH(gargalo.horas)}): atacar essa etapa primeiro.` : ""}` });
  }
  if (t.respostaMin != null && t.respostaMin > e.metas.resposta_min) out.push({ id: "resposta", nivel: "media", titulo: "Resposta lenta",
    texto: `A equipe leva ${Math.round(t.respostaMin)} min para acionar/atribuir (meta ${e.metas.resposta_min} min).${e.podeConfigurar ? " Ligue a distribuição automática em Configurações." : ""}` });

  // Placas com 3+ chamados em 30 dias → preventiva.
  const em30 = e.chamados.filter((c) => c.etapa !== "cancelado" && agora - Date.parse(c.aberto_em) <= 30 * 86_400_000);
  const porPlaca = new Map<string, number>();
  for (const c of em30) porPlaca.set(c.placa, (porPlaca.get(c.placa) ?? 0) + 1);
  const reinc = [...porPlaca].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]);
  for (const [placa, n] of reinc.slice(0, 2)) out.push({ id: `prev-${placa}`, nivel: "media", titulo: `${placa}: ${n} chamados em 30 dias`,
    texto: "Programar inspeção preventiva antes da próxima quebra.", acao: { tipo: "placa", placa, rotulo: "Filtrar placa" } });

  const pior = e.ind.dispFilial[0];
  if (pior && pior.valor * 100 < e.metas.disponibilidade_pct) out.push({ id: "filial", nivel: "media", titulo: `Disponibilidade baixa em ${pior.nome}`,
    texto: `${(pior.valor * 100).toFixed(1).replace(".", ",")}% no período (meta ${e.metas.disponibilidade_pct}%), ${Math.round(pior.horas)} h de veículo parado.` });

  // Atendente com o dobro da média de chamados ativos (e 3 ou mais).
  const at = e.usuarios.filter((u) => u.atendente && u.ativo);
  if (at.length > 1) {
    const carga = at.map((u) => ({ u, n: ativos.filter((c) => c.atendente_id === u.id).length }));
    const med = carga.reduce((s, x) => s + x.n, 0) / at.length;
    const cheio = carga.filter((x) => x.n >= 3 && x.n >= 2 * med).sort((a, b) => b.n - a.n)[0];
    if (cheio) out.push({ id: "carga", nivel: "media", titulo: `${cheio.u.nome} sobrecarregado(a)`,
      texto: `${cheio.n} chamados em andamento (média da equipe: ${med.toFixed(1).replace(".", ",")}). Redistribuir.`, acao: { tipo: "atendimento", filtro: { atendente: cheio.u.id }, rotulo: "Ver chamados" } });
  }

  // Ocorrência que mais cresceu contra o período anterior.
  const contar = (l: Chamado[]) => { const m = new Map<string, number>(); for (const c of l) if (c.tipo_ocorrencia_id) m.set(c.tipo_ocorrencia_id, (m.get(c.tipo_ocorrencia_id) ?? 0) + 1); return m; };
  const ini = agora - e.dias * 86_400_000;
  const atual = contar(e.chamados.filter((c) => c.etapa !== "cancelado" && Date.parse(c.aberto_em) >= ini)), antes = contar(e.anteriores);
  const alta = [...atual].map(([id, n]) => ({ id, n, a: antes.get(id) ?? 0 })).filter((x) => x.n >= 3 && x.n >= 1.5 * Math.max(1, x.a)).sort((a, b) => b.n - b.a - (a.n - a.a))[0];
  if (alta) out.push({ id: "ocorrencia", nivel: "info", titulo: `${e.tiposOcorrencia.find((x) => x.id === alta.id)?.nome ?? "Ocorrência"} em alta`,
    texto: `${alta.n} chamados nos últimos ${e.dias} dias contra ${alta.a} no período anterior. Verificar causa comum (rota, fornecedor, peça).` });

  if (!out.length) out.push({ id: "ok", nivel: "ok", titulo: "Operação dentro das metas", texto: "Nenhuma ação sugerida agora. As sugestões se atualizam sozinhas." });
  const ordem = { alta: 0, media: 1, info: 2, ok: 3 };
  return out.sort((a, b) => ordem[a.nivel] - ordem[b.nivel]);
}

export const fmtH = (h: number | null) => (h == null ? "—" : h < 1 ? `${Math.round(h * 60)} min` : `${h.toFixed(1).replace(".", ",")} h`);
