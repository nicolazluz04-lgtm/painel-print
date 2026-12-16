// Permissões por perfil (item 2). A mesma regra está no banco (RLS em supabase/migrations/101_sos_schema.sql);
// aqui ela serve para esconder o que o perfil não usa e para o modo demonstração recusar a gravação.
import type { Chamado, Perfil, Usuario } from "./tipos";

export type Tela = "dashboard" | "mapa" | "chamados" | "frota" | "cadastros" | "relatorios" | "notificacoes" | "auditoria" | "configuracoes" | "financeiro";

const TELAS: Record<Perfil, Tela[]> = {
  supervisor: ["dashboard", "mapa", "chamados", "financeiro", "frota", "cadastros", "relatorios", "notificacoes", "auditoria", "configuracoes"],
  equipe: ["dashboard", "mapa", "chamados", "financeiro", "frota"],
  filial: ["dashboard", "mapa", "chamados", "frota"],
  financeiro: ["financeiro", "dashboard", "chamados", "frota"],
};

export function podeVerTela(u: Usuario, t: Tela) { return TELAS[u.perfil].includes(t); }

/** Quais chamados o usuário enxerga. */
export function podeVerChamado(u: Usuario, c: Pick<Chamado, "atendente_id" | "filial_id">) {
  if (u.perfil === "supervisor" || u.perfil === "financeiro") return true;
  if (u.perfil === "equipe") return c.atendente_id === u.id || c.atendente_id === null;
  return !!u.filial_id && c.filial_id === u.filial_id;
}

/** Abrir chamado: todos os perfis; a filial só para a própria filial. */
export function podeAbrirChamado(u: Usuario, filialId: string | null) {
  if (u.perfil === "financeiro") return false;
  if (u.perfil === "filial") return !!u.filial_id && filialId === u.filial_id;
  return true;
}

/** Registrar andamento operacional (etapas, diagnóstico, justificativa, custos). */
export function podeAtualizarChamado(u: Usuario, c: Pick<Chamado, "atendente_id">) {
  if (u.perfil === "supervisor") return true;
  return u.perfil === "equipe" && c.atendente_id === u.id;
}

/** Observação administrativa (não zera o relógio): quem vê o chamado pode registrar. */
export function podeObservar(u: Usuario, c: Pick<Chamado, "atendente_id" | "filial_id">) { return podeVerChamado(u, c); }

/** Atribuir/trocar o responsável: supervisor; a equipe pode assumir um chamado sem responsável. */
export function podeAtribuir(u: Usuario, c: Pick<Chamado, "atendente_id">, novo: string | null) {
  if (u.perfil === "supervisor") return true;
  return u.perfil === "equipe" && c.atendente_id === null && novo === u.id;
}

export function podeLancarCusto(u: Usuario, c: Pick<Chamado, "atendente_id">) { return podeAtualizarChamado(u, c); }
export function podeEditarCadastros(u: Usuario) { return u.perfil === "supervisor"; }
export function podeConfigurar(u: Usuario) { return u.perfil === "supervisor"; }

/** Solicitar pagamento: quem atende o chamado (ou o supervisor), depois que o veículo foi liberado. */
export function podeSolicitarPagamento(u: Usuario, c: Pick<Chamado, "atendente_id" | "etapa">) {
  return podeAtualizarChamado(u, c) && (c.etapa === "liberado" || c.etapa === "encerrado");
}
/** Aprovar, recusar e marcar como pago: supervisor e analista financeiro. */
export function podeDecidirPagamento(u: Usuario) { return u.perfil === "supervisor" || u.perfil === "financeiro"; }
/** Quem vê uma solicitação: supervisor e financeiro todas; a equipe as dos chamados que vê. */
export function podeVerPagamento(u: Usuario, c: Pick<Chamado, "atendente_id" | "filial_id"> | undefined) {
  if (podeDecidirPagamento(u)) return true;
  return u.perfil === "equipe" && !!c && podeVerChamado(u, c);
}

export const NOME_PERFIL: Record<Perfil, string> = { supervisor: "Supervisor", equipe: "Equipe SOS", filial: "Filial", financeiro: "Analista financeiro" };
