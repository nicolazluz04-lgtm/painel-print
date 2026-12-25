// Contrato da camada de dados. Duas implementações:
//  - demo.ts: MODO DEMONSTRAÇÃO, dados fictícios guardados só neste navegador (localStorage + IndexedDB);
//  - supabase.ts: banco PostgreSQL do Supabase (persistência real, RLS por perfil, auditoria e regras em gatilhos).
import type { Chamado, Colecao, Config, Dados, Usuario } from "../domain/tipos";
import type { NovaAtualizacao } from "../domain/regras";

export type Modo = "demo" | "supabase";

export interface NovoChamado extends Omit<Chamado, "id" | "numero" | "aberto_em" | "aberto_por" | "etapa" | "ultima_valida_em" | "espera_ate" | "espera_motivo" | "liberado_em" | "encerrado_em"> {}

export interface Armazenamento {
  modo: Modo;
  carregar(): Promise<Dados>;
  inserir<T extends { id: string }>(col: Colecao, row: Omit<T, "id"> & { id?: string }): Promise<T>;
  atualizar<T>(col: Colecao, id: string, patch: Partial<T>): Promise<T>;
  remover(col: Colecao, id: string): Promise<void>;
  salvarConfig(cfg: Config): Promise<void>;
  abrirChamado(c: NovoChamado): Promise<Chamado>;
  /** Grava o registro na linha do tempo e aplica o efeito no chamado, numa operação só. */
  registrarAtualizacao(chamadoId: string, a: NovaAtualizacao): Promise<{ atualizacaoId: string }>;
  /** Exclui a O.S. e o que depende dela (linha do tempo, anexos, custos, posições). Só supervisor/administrador; fica na auditoria. */
  excluirChamado(id: string, motivo: string): Promise<void>;
  enviarArquivo(file: File): Promise<string>;
  urlArquivo(caminho: string): Promise<string>;
  /** Avisa quando outro usuário muda os dados (tempo real). Devolve a função que cancela. */
  assinar(aoMudar: () => void): () => void;
  sair(): Promise<void>;
  usuario: Usuario;
}

export function novoId() {
  return (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
}

export class ErroPermissao extends Error {
  constructor(msg = "Seu perfil não tem permissão para esta ação.") { super(msg); }
}
