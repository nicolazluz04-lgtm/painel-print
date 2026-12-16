// Regras de monitoramento de tempo sem andamento (item 9).
// Funções puras: usadas pelos cards, pelo mapa, pelos indicadores e pelos testes (alertas.test.ts).
import type { Chamado, Config, Etapa, TipoAtualizacao } from "./tipos";

export type NivelAlerta = "normal" | "atencao" | "alerta" | "critico" | "liberado";

export const NIVEIS: { id: NivelAlerta; nome: string }[] = [
  { id: "normal", nome: "Normal" },
  { id: "atencao", nome: "Atenção" },
  { id: "alerta", nome: "Alerta" },
  { id: "critico", nome: "Crítico" },
  { id: "liberado", nome: "Liberado" },
];

const MIN = 60_000;

export function etapaFinalizada(e: Etapa) { return e === "liberado" || e === "encerrado" || e === "cancelado"; }

/**
 * Se um registro da linha do tempo reinicia o relógio de inatividade.
 * Observação administrativa e troca de responsável nunca reiniciam.
 * Justificativa de espera só conta se a configuração permitir.
 */
export function registroValido(tipo: TipoAtualizacao, cfg: Config): boolean {
  if (tipo === "etapa" || tipo === "operacional") return true;
  if (tipo === "justificativa") return cfg.justificativa_suspende;
  return false;
}

/** Limita o prazo pedido numa justificativa ao máximo configurado. */
export function prazoJustificativa(agora: Date, ateDesejado: Date, cfg: Config): Date {
  const max = new Date(agora.getTime() + cfg.justificativa_max_min * MIN);
  return ateDesejado > max ? max : ateDesejado;
}

export interface Monitoramento {
  nivel: NivelAlerta;
  /** Minutos desde a abertura do chamado (até a liberação, se liberado). */
  minutosTotal: number;
  /** Minutos sem atualização operacional válida (descontada a espera justificada em curso). */
  minutosSemAtualizacao: number;
  /** Espera justificada em curso (relógio suspenso). */
  emEsperaJustificada: boolean;
}

export function monitorar(c: Pick<Chamado, "etapa" | "aberto_em" | "ultima_valida_em" | "espera_ate" | "liberado_em" | "encerrado_em">, cfg: Config, agora: Date = new Date()): Monitoramento {
  const t = agora.getTime();
  const aberto = Date.parse(c.aberto_em);
  if (etapaFinalizada(c.etapa)) {
    const fim = Date.parse(c.liberado_em || c.encerrado_em || c.ultima_valida_em) || t;
    return { nivel: "liberado", minutosTotal: Math.max(0, Math.floor((fim - aberto) / MIN)), minutosSemAtualizacao: 0, emEsperaJustificada: false };
  }
  const minutosTotal = Math.max(0, Math.floor((t - aberto) / MIN));
  let ref = Math.max(Date.parse(c.ultima_valida_em) || aberto, aberto);
  const espera = c.espera_ate ? Date.parse(c.espera_ate) : NaN;
  const emEsperaJustificada = cfg.justificativa_suspende && Number.isFinite(espera) && espera > t;
  if (emEsperaJustificada) {
    return { nivel: "normal", minutosTotal, minutosSemAtualizacao: 0, emEsperaJustificada: true };
  }
  // Passado o prazo justificado, o relógio volta a correr a partir do fim da espera.
  if (cfg.justificativa_suspende && Number.isFinite(espera) && espera > ref) ref = espera;
  const minutosSemAtualizacao = Math.max(0, Math.floor((t - ref) / MIN));
  return { nivel: nivelPorMinutos(minutosSemAtualizacao, cfg), minutosTotal, minutosSemAtualizacao, emEsperaJustificada: false };
}

export function nivelPorMinutos(min: number, cfg: Config): NivelAlerta {
  if (min >= cfg.limite_critico) return "critico";
  if (min >= cfg.limite_alerta) return "alerta";
  if (min >= cfg.limite_atencao) return "atencao";
  return "normal";
}

/** Valida os limites informados pelo supervisor. Retorna a mensagem de erro ou null. */
export function validarLimites(cfg: Pick<Config, "limite_atencao" | "limite_alerta" | "limite_critico">): string | null {
  const { limite_atencao: a, limite_alerta: b, limite_critico: c } = cfg;
  if (![a, b, c].every((n) => Number.isInteger(n) && n > 0)) return "Informe minutos inteiros maiores que zero.";
  if (!(a < b && b < c)) return "Os limites precisam crescer: Atenção < Alerta < Crítico.";
  return null;
}

export function formatarDuracao(min: number): string {
  if (min < 60) return `${min}min`;
  const h = Math.floor(min / 60), m = min % 60;
  if (h < 24) return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
  const d = Math.floor(h / 24);
  return `${d}d${h % 24 ? ` ${h % 24}h` : ""}`;
}
