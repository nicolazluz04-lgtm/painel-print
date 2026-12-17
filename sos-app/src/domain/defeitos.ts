// Matriz de Defeitos (a mesma do painel antigo): Origem → Grupo → Sistema → Item → Falha (com código).
// O arquivo é grande (~140 KB): a janela de abertura carrega sob demanda com carregarMatriz().
import type { TipoOcorrencia } from "./tipos";

/** Falha: [nome, o que informar no complemento, código]. */
export type Falha = [string, string, string];
export interface MatrizDefeitos {
  origens: { sigla: string; nome: string; tipo: string }[];
  grupos: { sigla: string; nome: string; info: string }[];
  matriz: Record<string, { nome: string; sistemas: Record<string, Record<string, Falha[]>> }>;
}

let cache: Promise<MatrizDefeitos> | null = null;
export function carregarMatriz(): Promise<MatrizDefeitos> {
  cache ??= import("./matriz-defeitos.json").then((m) => (m.default ?? m) as unknown as MatrizDefeitos);
  return cache;
}

export const GRUPOS_DEFEITO = ["MEC", "ELE", "FUN", "BAU", "BOR"] as const;

/** Rótulo do complemento da falha ("Informar posição" → "Posição"). */
export function rotuloComplemento(c: string): string {
  const t = (c || "").trim();
  if (!t || /livre texto/i.test(t)) return "Observação (texto livre)";
  return t.replace(/^informar\s+/i, "").replace(/^digitar\s+/i, "").replace(/^./, (m) => m.toUpperCase());
}
export const complementoObrigatorio = (c: string) => !!(c || "").trim() && !/livre texto/i.test(c);

/** Tipo de ocorrência (cadastro) que corresponde ao grupo do defeito; o usuário pode trocar na janela. */
export function ocorrenciaDoGrupo(grupo: string, tipos: TipoOcorrencia[]): string {
  const ativos = tipos.filter((t) => t.ativo);
  const achar = (re: RegExp) => ativos.find((t) => re.test(t.nome))?.id;
  const porGrupo: Record<string, RegExp> = { MEC: /mec[aâ]n/i, ELE: /el[eé]tric/i, BOR: /pneu|borrach/i, FUN: /funil/i, BAU: /ba[uú]/i };
  return (porGrupo[grupo] && achar(porGrupo[grupo])) || achar(/outro/i) || "";
}

/** Texto curto do defeito para card, relatório e linha do tempo. */
export function textoDefeito(c: { grupo_defeito?: string; item_defeito?: string; falha_defeito?: string; complemento_defeito?: string }): string {
  return [c.grupo_defeito, c.item_defeito, c.falha_defeito].filter(Boolean).join(" › ") + (c.complemento_defeito ? ` (${c.complemento_defeito})` : "");
}
