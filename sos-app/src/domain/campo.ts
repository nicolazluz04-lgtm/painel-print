// Atendimento de campo: horários de cada passo (Aberto → Despachada → No local → Em reparo → Liberado),
// cronômetro de prazo por etapa (pausado enquanto aguarda peça/terceiro),
// evidências (fotos antes/depois, confirmação do motorista), kit sugerido por sintoma e mensagem pronta para o WhatsApp.
// Tudo é gravado na linha do tempo do chamado (atualizações e anexos): não precisa de colunas novas no banco.
import { FASES_CARD, faseDoCard, formatarPlaca, ordemEtapa } from "./regras";
import type { Atualizacao, Chamado } from "./tipos";

const MIN = 60_000;

// ── Prazos por etapa ──────────────────────────────────────────────────────
export interface PrazosEtapa { despacho_min: number; deslocamento_min: number; diagnostico_min: number; reparo_min: number }
export const PRAZOS_PADRAO: PrazosEtapa = { despacho_min: 15, deslocamento_min: 90, diagnostico_min: 30, reparo_min: 180 };
/** Prazo de cada passo (índice da fase em que o relógio está correndo). */
export const prazoDaFase = (p: PrazosEtapa, fase: number) => [p.despacho_min, p.deslocamento_min, p.diagnostico_min, p.reparo_min][fase] ?? null;
export const NOME_TRECHO = ["Despacho", "Deslocamento", "No local até o reparo", "Reparo"];

export type Cor = "verde" | "amarelo" | "vermelho";
/** Verde até 80% do prazo, amarelo até 100%, vermelho atrasado. */
export function corDoPrazo(min: number, prazo: number): Cor { return min > prazo ? "vermelho" : min >= prazo * 0.8 ? "amarelo" : "verde"; }

export interface Marcos {
  /** Quando cada passo começou (null = ainda não chegou). Índices de FASES_CARD. */
  em: (number | null)[];
  fase: number;
  /** Minutos gastos em cada trecho (0..3), sem as pausas de "aguardando peça". */
  trechoMin: (number | null)[];
  /** Minutos pausados aguardando peça/terceiro (total) e se está pausado agora. */
  pausaMin: number; pausadoDesde: number | null;
}

/** Marcos do chamado a partir das atualizações de etapa. */
export function marcosDoChamado(c: Chamado, ats: Atualizacao[], agora: number): Marcos {
  const t0 = Date.parse(c.aberto_em);
  const etapas = ats.filter((a) => a.chamado_id === c.id && a.tipo === "etapa" && a.etapa && a.etapa !== "cancelado")
    .map((a) => ({ t: Date.parse(a.criado_em), o: ordemEtapa(a.etapa!), e: a.etapa! })).sort((x, y) => x.t - y.t);
  const fase = faseDoCard(c.etapa);
  const em: (number | null)[] = FASES_CARD.map((f, i) => {
    if (i === 0) return t0;
    const o = ordemEtapa(f.etapa);
    return etapas.find((x) => x.o >= o)?.t ?? null;
  });
  // Um passo pulado (ex.: liberado direto do aberto) herda o horário do seguinte, para não ficar buraco.
  for (let i = em.length - 2; i >= 1; i--) if (em[i] == null && em[i + 1] != null) em[i] = em[i + 1];
  if (c.liberado_em && em[4] == null) em[4] = Date.parse(c.liberado_em);
  // Pausas: do registro "aguardando" até a próxima etapa.
  let pausaMin = 0, pausadoDesde: number | null = null;
  const pausas: [number, number][] = [];
  etapas.forEach((x, k) => {
    if (x.e !== "aguardando") return;
    const fim = etapas.slice(k + 1).find((y) => y.e !== "aguardando")?.t ?? null;
    if (fim == null && c.etapa === "aguardando") { pausadoDesde = x.t; pausas.push([x.t, agora]); }
    else if (fim != null) pausas.push([x.t, fim]);
  });
  const pausaEntre = (a: number, b: number) => pausas.reduce((s, [p, q]) => s + Math.max(0, Math.min(b, q) - Math.max(a, p)), 0);
  pausaMin = pausas.reduce((s, [p, q]) => s + (q - p), 0) / MIN;
  const trechoMin = [0, 1, 2, 3].map((i) => {
    const a = em[i]; if (a == null) return null;
    const b = em[i + 1] ?? (fase === i ? agora : null);
    if (b == null) return null;
    return Math.max(0, (b - a - pausaEntre(a, b)) / MIN);
  });
  return { em, fase, trechoMin, pausaMin, pausadoDesde };
}

/** Cronômetro da etapa atual: minutos (sem pausas), prazo e cor. null quando liberado/encerrado. */
export function cronometroAtual(m: Marcos, prazos: PrazosEtapa) {
  if (m.fase < 0 || m.fase > 3) return null;
  const min = m.trechoMin[m.fase] ?? 0;
  const prazo = prazoDaFase(prazos, m.fase)!;
  return { min, prazo, cor: corDoPrazo(min, prazo), trecho: NOME_TRECHO[m.fase], pausado: m.pausadoDesde != null };
}

// ── Evidências e confirmação do motorista ─────────────────────────────────
export const MARCA_ANTES = "Fotos do ANTES";
export const MARCA_DEPOIS = "Fotos do DEPOIS";
export const MARCA_MOTORISTA = "Confirmado pelo motorista";
export const MARCA_ASSINATURA = "assinatura digital anexada";

// ── Aguardando peça / terceiro ────────────────────────────────────────────
export const MARCA_PECA = "Aguardando peça/terceiro";
export const MARCA_RETOMADA = "Peça/terceiro chegou";
/** O que está faltando, da última marcação de "aguardando". */
export function pedidoPendente(c: Chamado, ats: Atualizacao[]) {
  if (c.etapa !== "aguardando") return null;
  const a = ats.filter((x) => x.chamado_id === c.id && x.tipo === "etapa" && x.etapa === "aguardando").sort((x, y) => y.criado_em.localeCompare(x.criado_em))[0];
  return a ? { desde: a.criado_em, texto: a.descricao.replace(`${MARCA_PECA}: `, "").replace(/\s*\(compras\/almoxarifado avisados\)/, ""), quem: a.usuario_nome } : null;
}

// ── Kit sugerido por sintoma ──────────────────────────────────────────────
const KITS: { id: string; nome: string; teste: RegExp; itens: string[] }[] = [
  { id: "eletrico", nome: "Elétrica", teste: /el[eé]tric|bateria|alternador|motor de partida|chicote|fus[ií]vel|l[aâ]mpada|ilumina/i,
    itens: ["Multímetro e caneta de polaridade", "Cabos de chupeta / auxiliar de partida 24 V", "Fusíveis e relés sortidos", "Fita isolante, terminais e alicate de crimpar", "Bateria reserva (se disponível)"] },
  { id: "ar", nome: "Ar / pneumático", teste: /pneum|vazamento de ar|\bar\b|compressor|v[aá]lvula|freio|lona|cuica|cu[ií]ca/i,
    itens: ["Engates e mangueiras de ar (nylon 6/8/10 mm)", "Conexões rápidas e veda-rosca", "Kit de reparo de válvula / cuíca", "Espuma detectora de vazamento", "Manômetro"] },
  { id: "arrefecimento", nome: "Arrefecimento", teste: /arrefec|aquec|superaquec|radiador|mangueira d|bomba d.?[aá]gua|temperatura|ventoinha/i,
    itens: ["Galão de água/aditivo (20 L)", "Mangueiras e abraçadeiras sortidas", "Correia do ventilador", "Fita de silicone de alta temperatura", "Termômetro infravermelho"] },
  { id: "pneu", nome: "Pneu / borracharia", teste: /pneu|borrach|roda|furo|estouro|c[aâ]mara/i,
    itens: ["Macaco hidráulico 30 t e calços", "Chave de roda / pneumática e soquetes", "Kit de reparo de pneu (macarrão/manchão)", "Calibrador e compressor", "Pneu reserva conferido"] },
  { id: "motor", nome: "Motor / alimentação", teste: /motor|aliment|combust[ií]vel|diesel|injet|filtro|arla|scr|admiss|turbo/i,
    itens: ["Filtros de combustível e separador de água", "Bomba manual de escorva (sangria)", "Diesel em galão (10 L)", "Scanner de diagnóstico", "Kit de vedação e trapos absorventes"] },
  { id: "transmissao", nome: "Transmissão / direção", teste: /transmiss|embreagem|c[aâ]mbio|cardan|diferencial|dire[cç][aã]o|quinta roda/i,
    itens: ["Fluido hidráulico / óleo de câmbio", "Cruzetas e parafusos de cardan", "Jogo de chaves combinadas grandes", "Graxa e engraxadeira", "Cinta de amarração"] },
  { id: "suspensao", nome: "Suspensão", teste: /suspens|mola|feixe|bolsa de ar|amortecedor|grampo/i,
    itens: ["Grampos de mola e porcas", "Bolsa de ar reserva", "Macaco garrafa e cavaletes", "Chave de impacto", "Torquímetro"] },
];
const KIT_BASICO = ["Cones, triângulo e colete refletivo", "Lanterna e luvas", "Caixa de ferramentas básica", "Celular carregado para fotos"];
export function kitSugerido(texto: string) {
  const kits = KITS.filter((k) => k.teste.test(texto));
  return { kits: kits.map((k) => k.nome), itens: [...new Set([...kits.flatMap((k) => k.itens), ...KIT_BASICO])] };
}
export const textoDoChamado = (c: Pick<Chamado, "descricao" | "grupo_defeito" | "sistema_defeito" | "item_defeito" | "falha_defeito">, ocorrencia = "") =>
  [ocorrencia, c.grupo_defeito === "ELE" ? "elétrica" : c.grupo_defeito === "BOR" ? "pneu" : "", c.sistema_defeito, c.item_defeito, c.falha_defeito, c.descricao].filter(Boolean).join(" ");

// ── Mensagem para o WhatsApp ──────────────────────────────────────────────
export function mensagemWhatsApp(o: {
  c: Chamado; filial?: string; ocorrencia?: string; atendente?: string; marcos: Marcos; prazos: PrazosEtapa; pedido?: string | null; agora: number;
}) {
  const { c, marcos: m } = o;
  const hora = (t: number) => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const fase = FASES_CARD[m.fase]?.nome ?? "Cancelado";
  let previsao = "";
  if (m.fase === 1 && m.em[1] != null) previsao = `Previsão de chegada: ~${hora(m.em[1] + o.prazos.deslocamento_min * MIN)}`;
  else if (m.fase === 0) previsao = `Previsão de despacho: ~${hora(Date.parse(c.aberto_em) + o.prazos.despacho_min * MIN)}`;
  else if (m.fase === 2 || m.fase === 3) previsao = m.em[2] ? `Mecânico no local desde ${hora(m.em[2])}` : "";
  const linhas = [
    `*SOS Print · OS #${c.numero}*`,
    `🚛 Placa: *${formatarPlaca(c.placa)}*${c.modelo ? ` (${[c.modelo, c.marca].filter(Boolean).join(" ")})` : ""}`,
    `📍 Local: ${c.local_descricao || o.filial || "—"}`,
    `🔧 Ocorrência: ${o.ocorrencia || c.descricao || "—"}`,
    `👷 Responsável: ${o.atendente || "a definir"}`,
    `📌 Status: *${fase}*${o.pedido ? ` · aguardando: ${o.pedido}` : ""}`,
    previsao && `⏱ ${previsao}`,
    `Atualizado às ${hora(o.agora)}.`,
  ];
  return linhas.filter(Boolean).join("\n");
}

/** Prazos por etapa da configuração (guardados junto com as metas). */
export const prazosDe = (cfg: { metas?: Partial<Record<string, number>> }): PrazosEtapa => {
  const m = cfg.metas ?? {};
  const v = (k: keyof PrazosEtapa) => (typeof m[k] === "number" && m[k]! > 0 ? m[k]! : PRAZOS_PADRAO[k]);
  return { despacho_min: v("despacho_min"), deslocamento_min: v("deslocamento_min"), diagnostico_min: v("diagnostico_min"), reparo_min: v("reparo_min") };
};
export const NOME_PRAZO: Record<keyof PrazosEtapa, string> = {
  despacho_min: "Despacho: aberto até viatura despachada (min)", deslocamento_min: "Deslocamento: despachada até mecânico no local (min)",
  diagnostico_min: "No local até começar o reparo (min)", reparo_min: "Reparo até liberar, sem pausas de peça (min)",
};
