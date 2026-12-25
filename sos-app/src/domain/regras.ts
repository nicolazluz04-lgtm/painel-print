// Efeito de cada registro da linha do tempo sobre o chamado, e notificações geradas.
// No banco, a mesma regra roda nos gatilhos sos_aplicar_atualizacao() e sos_notificar_chamado()
// (supabase/migrations/101_sos_schema.sql). No modo demonstração ela roda aqui.
import { prazoJustificativa, registroValido } from "./alertas";
import { ETAPAS, type Atualizacao, type Chamado, type Config, type Etapa, type EventoNotificacao } from "./tipos";

export function ordemEtapa(e: Etapa): number {
  if (e === "cancelado") return 99;
  return ETAPAS.findIndex((x) => x.id === e);
}
export function nomeEtapa(e: Etapa | null | undefined): string {
  if (!e) return "";
  if (e === "cancelado") return "Cancelado";
  return ETAPAS.find((x) => x.id === e)?.nome ?? e;
}

/** Situação resumida do chamado, usada nos indicadores e filtros. */
export type Situacao = "aguardando_atendimento" | "em_atendimento" | "aguardando_peca" | "liberado" | "encerrado" | "cancelado";
export const NOME_SITUACAO: Record<Situacao, string> = {
  aguardando_atendimento: "Aguardando atendimento",
  em_atendimento: "Em atendimento",
  aguardando_peca: "Aguardando peça/autorização",
  liberado: "Liberado",
  encerrado: "Encerrado",
  cancelado: "Cancelado",
};
export function situacao(c: Pick<Chamado, "etapa" | "atendente_id">): Situacao {
  switch (c.etapa) {
    case "liberado": return "liberado";
    case "encerrado": return "encerrado";
    case "cancelado": return "cancelado";
    case "aguardando": return "aguardando_peca";
    case "aberto":
    case "equipe_acionada": return "aguardando_atendimento";
    default: return c.atendente_id ? "em_atendimento" : "aguardando_atendimento";
  }
}
export function chamadoAberto(c: Pick<Chamado, "etapa">) { return c.etapa !== "encerrado" && c.etapa !== "cancelado"; }

export interface NovaAtualizacao {
  tipo: Atualizacao["tipo"];
  etapa?: Etapa | null;
  descricao: string;
  lat?: number | null;
  lng?: number | null;
  corrige_id?: string | null;
  /** Justificativa: até quando a espera está justificada. */
  espera_ate?: string | null;
  /** Atribuição: novo responsável. */
  atendente_id?: string | null;
}

/** Valida o registro antes de gravar. Retorna a mensagem de erro ou null. */
export function validarAtualizacao(c: Chamado, a: NovaAtualizacao): string | null {
  if (!a.descricao.trim() && a.tipo !== "atribuicao") return "Descreva a atualização.";
  if (c.etapa === "encerrado" || c.etapa === "cancelado") {
    if (a.tipo !== "observacao" && a.tipo !== "correcao") return "Chamado encerrado: só é possível registrar observação ou correção.";
  }
  if (a.tipo === "etapa") {
    if (!a.etapa) return "Escolha a etapa.";
    if (a.etapa === c.etapa) return "O chamado já está nesta etapa. Use \"Andamento do serviço\" para registrar progresso.";
    if (a.etapa === "aberto") return "Não é possível voltar para \"Chamado aberto\".";
  }
  if (a.tipo === "justificativa") {
    if (!a.espera_ate) return "Informe até quando a espera está justificada.";
    if (Date.parse(a.espera_ate) <= Date.now()) return "O prazo da espera precisa estar no futuro.";
  }
  if (a.tipo === "correcao" && !a.corrige_id) return "Indique o registro corrigido.";
  return null;
}

/** Aplica o registro ao chamado: devolve as mudanças no chamado e o registro completo. */
export function aplicarAtualizacao(c: Chamado, a: NovaAtualizacao, cfg: Config, agora: Date): { patch: Partial<Chamado>; valida: boolean; espera_ate: string | null } {
  const iso = agora.toISOString();
  const patch: Partial<Chamado> = {};
  let valida = registroValido(a.tipo, cfg);
  let espera_ate: string | null = null;

  if (a.tipo === "etapa" && a.etapa) {
    patch.etapa = a.etapa;
    if (a.etapa === "liberado") patch.liberado_em = iso;
    if (a.etapa === "encerrado") { patch.encerrado_em = iso; if (!c.liberado_em) patch.liberado_em = iso; }
    if (a.etapa === "cancelado") patch.encerrado_em = iso;
  }
  if (a.tipo === "justificativa" && a.espera_ate) {
    espera_ate = prazoJustificativa(agora, new Date(a.espera_ate), cfg).toISOString();
    if (cfg.justificativa_suspende) { patch.espera_ate = espera_ate; patch.espera_motivo = a.descricao; }
  }
  if (a.tipo === "atribuicao") {
    patch.atendente_id = a.atendente_id ?? null;
    // Atribuir o primeiro responsável faz o chamado avançar para "Responsável atribuído" (mudança de status).
    if (a.atendente_id && ordemEtapa(c.etapa) < ordemEtapa("responsavel_atribuido")) {
      patch.etapa = "responsavel_atribuido";
      valida = true;
    }
  }
  if (valida) {
    patch.ultima_valida_em = iso;
    // Uma atualização válida encerra a espera justificada anterior (exceto a própria justificativa).
    if (a.tipo !== "justificativa") { patch.espera_ate = null; patch.espera_motivo = null; }
  }
  return { patch, valida, espera_ate };
}

/** Eventos de notificação que uma mudança no chamado gera (WhatsApp, item 13). */
export function eventosDaMudanca(antes: Chamado | null, depois: Chamado): EventoNotificacao[] {
  if (!antes) return ["novo_chamado"];
  const ev: EventoNotificacao[] = [];
  if (depois.atendente_id && depois.atendente_id !== antes.atendente_id) ev.push("responsavel_atribuido");
  if (depois.etapa !== antes.etapa) ev.push(depois.etapa === "liberado" ? "veiculo_liberado" : "mudanca_status");
  return ev;
}

export const NOME_EVENTO: Record<EventoNotificacao, string> = {
  novo_chamado: "Novo chamado",
  responsavel_atribuido: "Responsável atribuído",
  mudanca_status: "Mudança de status",
  chamado_critico: "Chamado crítico",
  sem_atualizacao: "Veículo sem atualização",
  veiculo_liberado: "Veículo liberado",
};

export function mensagemEvento(ev: EventoNotificacao, c: Chamado, extra: { atendente?: string; filial?: string } = {}): string {
  const base = `SOS #${c.numero} · ${c.placa}${extra.filial ? ` · ${extra.filial}` : ""}`;
  switch (ev) {
    case "novo_chamado": return `${base}: novo chamado aberto. ${c.descricao.slice(0, 120)}`;
    case "responsavel_atribuido": return `${base}: responsável ${extra.atendente ?? "atribuído"}.`;
    case "mudanca_status": return `${base}: etapa "${nomeEtapa(c.etapa)}".`;
    case "veiculo_liberado": return `${base}: veículo liberado.`;
    case "chamado_critico": return `${base}: chamado CRÍTICO, sem atualização dentro do limite.`;
    case "sem_atualizacao": return `${base}: veículo sem atualização operacional (alerta).`;
  }
}

/** Normaliza placa: maiúsculas, sem traço/espaço. Aceita padrão antigo (ABC1234) e Mercosul (ABC1D23). */
export function normalizarPlaca(p: string) { return p.toUpperCase().replace(/[^A-Z0-9]/g, ""); }
export function placaValida(p: string) { return /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(normalizarPlaca(p)); }
export function formatarPlaca(p: string) { const n = normalizarPlaca(p); return n.length === 7 ? `${n.slice(0, 3)}-${n.slice(3)}` : n; }

/** Status resumidos dos botões do card (passo a passo). Cada um corresponde a uma etapa da linha do tempo. */
export const FASES_CARD = [
  { id: "aberto", nome: "Chamado aberto", curto: "Aberto", etapa: "aberto", ate: "responsavel_atribuido" },
  { id: "despachada", nome: "Viatura despachada", curto: "Despachada", etapa: "deslocamento", ate: "deslocamento" },
  { id: "local", nome: "Mecânico no local", curto: "No local", etapa: "chegada", ate: "diagnostico" },
  { id: "reparo", nome: "Em reparo", curto: "Em reparo", etapa: "execucao", ate: "aguardando" },
  { id: "liberado", nome: "Liberado", curto: "Liberado", etapa: "liberado", ate: "encerrado" },
] as const satisfies readonly { id: string; nome: string; curto: string; etapa: Etapa; ate: Etapa }[];

/** Índice da fase atual do card (0..4) a partir da etapa detalhada do chamado. */
export function faseDoCard(e: Etapa): number {
  const o = ordemEtapa(e);
  if (e === "cancelado") return -1;
  return FASES_CARD.findIndex((f) => o <= ordemEtapa(f.ate));
}
