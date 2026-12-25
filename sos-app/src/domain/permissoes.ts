// Permissões por perfil (item 2). A mesma regra está no banco (RLS em supabase/migrations/101_sos_schema.sql);
// aqui ela serve para esconder o que o perfil não usa e para o modo demonstração recusar a gravação.
import type { Chamado, Perfil, Usuario } from "./tipos";

export type Tela = "dashboard" | "tv" | "fechamento" | "exclusoes" | "atendimento" | "mapa" | "chamados" | "cadastros" | "relatorios" | "notificacoes" | "auditoria" | "configuracoes";

const TODAS: Tela[] = ["dashboard", "tv", "atendimento", "mapa", "chamados", "cadastros", "relatorios", "notificacoes", "auditoria", "configuracoes", "exclusoes"];
const TELAS: Record<Perfil, Tela[]> = {
  supervisor: [...TODAS, "fechamento"],
  adm: [...TODAS, "fechamento"],
  equipe: TODAS,
  filial: ["dashboard", "tv", "atendimento", "mapa", "chamados"],
  /** Gerente: só acompanha (Dashboard, Atendimento, Mapa, Modo TV e os chamados), sem editar nada. */
  gerente: ["dashboard", "tv", "atendimento", "mapa", "chamados"],
};

/** Supervisor e Administrador: além de ver e editar tudo, são os únicos que EXCLUEM e que definem acessos (usuários e senhas). */
export function ehGestor(u: Usuario) { return u.perfil === "supervisor" || u.perfil === "adm"; }
/** Atendente técnico, supervisor e administrador: veem tudo e editam tudo (excluir só o gestor). */
export function ehGeral(u: Usuario) { return u.perfil !== "filial" && u.perfil !== "gerente"; }
/** Gerente: só visualização. */
export function somenteLeitura(u: Usuario) { return u.perfil === "gerente"; }

export function podeVerTela(u: Usuario, t: Tela) { return TELAS[u.perfil].includes(t); }

/** Quais chamados o usuário enxerga: todos, exceto a filial (só os da própria filial). */
export function podeVerChamado(u: Usuario, c: Pick<Chamado, "atendente_id" | "filial_id">) {
  if (ehGeral(u) || somenteLeitura(u)) return true;
  return !!u.filial_id && c.filial_id === u.filial_id;
}

/** Abrir chamado: todos os perfis; a filial só para a própria filial. */
export function podeAbrirChamado(u: Usuario, filialId: string | null) {
  if (u.perfil === "filial") return !!u.filial_id && filialId === u.filial_id;
  return !somenteLeitura(u);
}

/** Registrar andamento (etapas, diagnóstico, justificativa, custos) e editar o chamado. */
export function podeAtualizarChamado(u: Usuario, _c?: Pick<Chamado, "atendente_id">) { return ehGeral(u); }

/** Observação administrativa (não zera o relógio): quem vê o chamado pode registrar. */
export function podeObservar(u: Usuario, c: Pick<Chamado, "atendente_id" | "filial_id">) { return !somenteLeitura(u) && podeVerChamado(u, c); }

/** Atribuir/trocar o responsável. */
export function podeAtribuir(u: Usuario, _c?: Pick<Chamado, "atendente_id">, _novo?: string | null) { return ehGeral(u); }

export function podeLancarCusto(u: Usuario, c: Pick<Chamado, "atendente_id">) { return podeAtualizarChamado(u, c); }
/** Cadastros: incluir e alterar todos os perfis gerais; usuários e acessos (senhas, perfis) só o gestor. */
export function podeEditarCadastros(u: Usuario, col?: string) { return col === "usuarios" ? ehGestor(u) : ehGeral(u); }
/** Excluir (cadastros, custos e qualquer outro registro que possa ser apagado): só supervisor e administrador. */
export function podeExcluir(u: Usuario) { return ehGestor(u); }
export function podeConfigurar(u: Usuario) { return ehGeral(u); }
/** Pedir a exclusão de uma O.S. ou cadastro: atendente técnico (quem não pode excluir direto). */
export function podeSolicitarExclusao(u: Usuario) { return ehGeral(u) && !ehGestor(u); }

export const NOME_PERFIL: Record<Perfil, string> = { supervisor: "Supervisor", adm: "Administrador", equipe: "Atendente técnico", filial: "Filial", gerente: "Gerente" };
