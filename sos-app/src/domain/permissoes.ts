// Permissões por perfil (item 2). A mesma regra está no banco (RLS em supabase/migrations/101_sos_schema.sql);
// aqui ela serve para esconder o que o perfil não usa e para o modo demonstração recusar a gravação.
import type { Chamado, Perfil, Usuario } from "./tipos";

export type Tela = "dashboard" | "mapa" | "chamados" | "cadastros" | "relatorios" | "notificacoes" | "auditoria" | "configuracoes" | "financeiro";

const TODAS: Tela[] = ["dashboard", "mapa", "chamados", "financeiro", "cadastros", "relatorios", "notificacoes", "auditoria", "configuracoes"];
const TELAS: Record<Perfil, Tela[]> = {
  supervisor: TODAS,
  adm: TODAS,
  equipe: TODAS,
  financeiro: ["financeiro", ...TODAS.filter((t) => t !== "financeiro")],
  filial: ["dashboard", "mapa", "chamados"],
};

/** Supervisor e Administrador: além de ver e editar tudo, são os únicos que EXCLUEM e que definem acessos (usuários e senhas). */
export function ehGestor(u: Usuario) { return u.perfil === "supervisor" || u.perfil === "adm"; }
/** Atendente técnico, analista financeiro, supervisor e administrador: veem tudo e editam tudo (excluir só o gestor). */
export function ehGeral(u: Usuario) { return u.perfil !== "filial"; }

export function podeVerTela(u: Usuario, t: Tela) { return TELAS[u.perfil].includes(t); }

/** Quais chamados o usuário enxerga: todos, exceto a filial (só os da própria filial). */
export function podeVerChamado(u: Usuario, c: Pick<Chamado, "atendente_id" | "filial_id">) {
  if (ehGeral(u)) return true;
  return !!u.filial_id && c.filial_id === u.filial_id;
}

/** Abrir chamado: todos os perfis; a filial só para a própria filial. */
export function podeAbrirChamado(u: Usuario, filialId: string | null) {
  if (u.perfil === "filial") return !!u.filial_id && filialId === u.filial_id;
  return true;
}

/** Registrar andamento (etapas, diagnóstico, justificativa, custos) e editar o chamado. */
export function podeAtualizarChamado(u: Usuario, _c?: Pick<Chamado, "atendente_id">) { return ehGeral(u); }

/** Observação administrativa (não zera o relógio): quem vê o chamado pode registrar. */
export function podeObservar(u: Usuario, c: Pick<Chamado, "atendente_id" | "filial_id">) { return podeVerChamado(u, c); }

/** Atribuir/trocar o responsável. */
export function podeAtribuir(u: Usuario, _c?: Pick<Chamado, "atendente_id">, _novo?: string | null) { return ehGeral(u); }

export function podeLancarCusto(u: Usuario, c: Pick<Chamado, "atendente_id">) { return podeAtualizarChamado(u, c); }
/** Cadastros: incluir e alterar todos os perfis gerais; usuários e acessos (senhas, perfis) só o gestor. */
export function podeEditarCadastros(u: Usuario, col?: string) { return col === "usuarios" ? ehGestor(u) : ehGeral(u); }
/** Excluir (cadastros, custos e qualquer outro registro que possa ser apagado): só supervisor e administrador. */
export function podeExcluir(u: Usuario) { return ehGestor(u); }
export function podeConfigurar(u: Usuario) { return ehGeral(u); }

/** Solicitar pagamento: no passo "Pagamento" do card (antes de liberar) ou depois. */
export function podeSolicitarPagamento(u: Usuario, c: Pick<Chamado, "atendente_id" | "etapa">) {
  return podeAtualizarChamado(u, c) && c.etapa !== "cancelado";
}
/** Confirmar o pagamento (comprovante + NF) ou recusar: analista financeiro, supervisor e administrador. */
export function podeDecidirPagamento(u: Usuario) { return ehGestor(u) || u.perfil === "financeiro"; }
/** Quem vê as solicitações: todos os perfis gerais. */
export function podeVerPagamento(u: Usuario, _c?: Pick<Chamado, "atendente_id" | "filial_id">) { return ehGeral(u); }

export const NOME_PERFIL: Record<Perfil, string> = { supervisor: "Supervisor", adm: "Administrador", equipe: "Atendente técnico", financeiro: "Analista financeiro", filial: "Filial" };
