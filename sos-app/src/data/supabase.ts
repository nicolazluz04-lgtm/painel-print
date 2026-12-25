// Persistência real: PostgreSQL do Supabase. Permissões no RLS; número do chamado, validade das
// atualizações, efeito no chamado, auditoria e notificações nos gatilhos (supabase/migrations/101_sos_schema.sql).
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { NovaAtualizacao } from "../domain/regras";
import { CONFIG_PADRAO, type Chamado, type Colecao, type Config, type Dados, type Usuario } from "../domain/tipos";
import { novoId, type Armazenamento, type NovoChamado } from "./armazenamento";

declare global { interface Window { SOS_CONFIG?: { SUPABASE_URL?: string; SUPABASE_ANON_KEY?: string; PERMITIR_DEMO?: boolean; MAPA_URL?: string; MAPA_ATRIBUICAO?: string } } }

export function supabaseConfigurado() {
  const c = window.SOS_CONFIG;
  return !!(c?.SUPABASE_URL && c?.SUPABASE_ANON_KEY);
}

let cliente: SupabaseClient | null = null;
export function sb(): SupabaseClient {
  if (!cliente) {
    const c = window.SOS_CONFIG!;
    cliente = createClient(c.SUPABASE_URL!, c.SUPABASE_ANON_KEY!);
  }
  return cliente;
}

const tabela = (col: Colecao | "config") => `sos_${col}`;

function erro(e: { message: string } | null) {
  if (!e) return;
  const m = e.message || "Erro no banco";
  if (/row-level security|permission denied/i.test(m)) throw new Error("Seu perfil não tem permissão para esta ação.");
  throw new Error(m);
}

/**
 * Cada pessoa entra com o próprio USUÁRIO (ex.: "ana.souza"). No Supabase Auth a conta fica com um
 * e-mail técnico "<usuário>@DOMINIO_LOGIN", que nunca recebe mensagens; quem digitar um e-mail real
 * cadastrado também consegue entrar (contas antigas).
 */
export const DOMINIO_LOGIN = "usuarios.gestao-sos.local";
export const emailDoLogin = (login: string) => `${login.trim().toLowerCase()}@${DOMINIO_LOGIN}`;
export const LOGIN_VALIDO = /^[a-z0-9][a-z0-9._-]{2,29}$/;

export async function entrarSupabase(usuarioOuEmail: string, senha: string): Promise<Usuario> {
  const v = usuarioOuEmail.trim().toLowerCase();
  const r = await sb().auth.signInWithPassword({ email: v.includes("@") ? v : emailDoLogin(v), password: senha });
  if (r.error) throw new Error(r.error.message === "Invalid login credentials" ? "Usuário ou senha incorretos." : r.error.message);
  return perfilDaSessao();
}

/** Perfil do usuário logado (tabela sos_usuarios). Sem cadastro ativo, não entra. */
export async function perfilDaSessao(): Promise<Usuario> {
  const s = (await sb().auth.getSession()).data.session;
  if (!s) throw new Error("Sessão expirada.");
  const em = (s.user.email ?? "").toLowerCase();
  const q = sb().from("sos_usuarios").select("*").eq("ativo", true);
  const r = await (em.endsWith("@" + DOMINIO_LOGIN) ? q.eq("login", em.slice(0, -DOMINIO_LOGIN.length - 1)) : q.eq("email", em)).maybeSingle();
  if (r.error || !r.data) {
    await sb().auth.signOut();
    throw new Error("Seu login não está cadastrado (ou está inativo) na Gestão SOS. Peça ao supervisor.");
  }
  return r.data as Usuario;
}

/** Senha inicial ou redefinida pelo supervisor: a pessoa precisa criar a própria antes de usar o sistema. */
export async function precisaTrocarSenha(): Promise<boolean> {
  const s = (await sb().auth.getSession()).data.session;
  return s?.user.user_metadata?.trocar_senha === true;
}

export const SENHA_INICIAL_PADRAO = "Print@123";
export function validarNovaSenha(nova: string, confirma: string): string {
  if (nova.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
  if (!/[A-Za-z]/.test(nova) || !/\d/.test(nova)) return "Use letras e números na senha.";
  if (nova.toLowerCase() === SENHA_INICIAL_PADRAO.toLowerCase()) return "Escolha uma senha diferente da senha inicial.";
  if (nova !== confirma) return "As duas senhas não são iguais.";
  return "";
}

/** Troca a senha de quem está logado e tira a obrigação de troca. */
export async function trocarMinhaSenha(nova: string) {
  const r = await sb().auth.updateUser({ password: nova, data: { trocar_senha: false } });
  if (r.error) throw new Error(/different from the old/i.test(r.error.message) ? "A nova senha precisa ser diferente da atual." : r.error.message);
}

export async function sairSupabase() { await sb().auth.signOut(); }

export async function sessaoExistente(): Promise<Usuario | null> {
  if (!supabaseConfigurado()) return null;
  const s = (await sb().auth.getSession()).data.session;
  if (!s) return null;
  try { return await perfilDaSessao(); } catch { return null; }
}

async function todos<T>(col: Colecao, ordem?: { coluna: string; limite: number }): Promise<T[]> {
  let q = sb().from(tabela(col)).select("*");
  if (ordem) q = q.order(ordem.coluna, { ascending: false }).limit(ordem.limite);
  const r = await q;
  erro(r.error);
  return (r.data ?? []) as T[];
}

export function criarSupabase(usuario: Usuario): Armazenamento {
  return {
    modo: "supabase",
    usuario,
    async carregar(): Promise<Dados> {
      const sup = usuario.perfil !== "filial" && usuario.perfil !== "gerente";
      const [usuarios, filiais, motoristas, marcas, modelos, tipos_veiculo, veiculos, tipos_ocorrencia, categorias_despesa, responsaveis,
        chamados, atualizacoes, anexos, reportes, custos, posicoes, notificacoes, auditoria, cfg, solicitacoes] = await Promise.all([
        todos("usuarios"), todos("filiais"), todos("motoristas"), todos("marcas"), todos("modelos"), todos("tipos_veiculo"), todos("veiculos"),
        todos("tipos_ocorrencia"), todos("categorias_despesa"), todos("responsaveis"),
        todos("chamados", { coluna: "aberto_em", limite: 5000 }), todos("atualizacoes", { coluna: "criado_em", limite: 20000 }),
        todos("anexos", { coluna: "criado_em", limite: 5000 }), todos("reportes", { coluna: "criado_em", limite: 5000 }),
        todos("custos", { coluna: "criado_em", limite: 10000 }), todos("posicoes", { coluna: "registrado_em", limite: 3000 }),
        sup ? todos("notificacoes", { coluna: "criado_em", limite: 500 }) : Promise.resolve([]),
        sup ? todos("auditoria", { coluna: "criado_em", limite: 1000 }) : Promise.resolve([]),
        sb().from("sos_config").select("*").eq("id", 1).maybeSingle(),
        sup ? todos("solicitacoes", { coluna: "criado_em", limite: 1000 }).catch(() => []) : Promise.resolve([]),
      ]);
      const config: Config = { ...CONFIG_PADRAO, ...((cfg.data as Partial<Config>) ?? {}) };
      return { usuarios, filiais, motoristas, marcas, modelos, tipos_veiculo, veiculos, tipos_ocorrencia, categorias_despesa, responsaveis,
        chamados, atualizacoes, anexos, reportes, custos: (custos as { valor: number | string }[]).map((c) => ({ ...c, valor: Number(c.valor) })),
        posicoes, notificacoes, auditoria, solicitacoes, config } as Dados;
    },
    async inserir<T extends { id: string }>(col: Colecao, row: Omit<T, "id"> & { id?: string }) {
      const r = await sb().from(tabela(col)).insert({ ...row, id: row.id ?? novoId() }).select().single();
      erro(r.error);
      return r.data as T;
    },
    async atualizar<T>(col: Colecao, id: string, patch: Partial<T>) {
      const r = await sb().from(tabela(col)).update(patch as Record<string, unknown>).eq("id", id).select().maybeSingle();
      erro(r.error);
      if (!r.data) throw new Error("Seu perfil não tem permissão para esta ação.");
      return r.data as T;
    },
    async remover(col: Colecao, id: string) {
      const r = await sb().from(tabela(col)).delete().eq("id", id).select();
      erro(r.error);
      if (!r.data?.length) throw new Error("Não foi possível excluir (sem permissão ou registro em uso).");
    },
    async excluirChamado(id: string, motivo: string) {
      const r = await sb().rpc("sos_excluir_chamado", { p_id: id, p_motivo: motivo });
      erro(r.error);
    },
    async salvarConfig(cfg: Config) {
      const r = await sb().from("sos_config").update(cfg).eq("id", 1).select().maybeSingle();
      erro(r.error);
      if (!r.data) throw new Error("Seu perfil não tem permissão para esta ação.");
    },
    async abrirChamado(n: NovoChamado) {
      const { atendente_id, ...resto } = n;
      const r = await sb().from("sos_chamados").insert({ ...resto, id: novoId() }).select().single();
      erro(r.error);
      const c = r.data as Chamado;
      if (atendente_id) await this.registrarAtualizacao(c.id, { tipo: "atribuicao", atendente_id, descricao: "" });
      return c;
    },
    async registrarAtualizacao(chamadoId: string, a: NovaAtualizacao) {
      const id = novoId();
      const r = await sb().from("sos_atualizacoes").insert({
        id, chamado_id: chamadoId, tipo: a.tipo, etapa: a.etapa ?? null, descricao: a.descricao, lat: a.lat ?? null, lng: a.lng ?? null,
        corrige_id: a.corrige_id ?? null, espera_ate: a.espera_ate ?? null, atendente_id: a.atendente_id ?? null,
      });
      erro(r.error);
      return { atualizacaoId: id };
    },
    async enviarArquivo(file: File) {
      const caminho = `${new Date().toISOString().slice(0, 7)}/${novoId()}/${file.name.replace(/[^\w.\-]+/g, "_")}`;
      const r = await sb().storage.from("sos-anexos").upload(caminho, file, { contentType: file.type || undefined });
      erro(r.error);
      return caminho;
    },
    async urlArquivo(caminho: string) {
      const r = await sb().storage.from("sos-anexos").createSignedUrl(caminho, 600);
      erro(r.error);
      return r.data?.signedUrl ?? "";
    },
    assinar(aoMudar) {
      let t: ReturnType<typeof setTimeout> | undefined;
      const adiar = () => { clearTimeout(t); t = setTimeout(aoMudar, 400); };
      const canal = sb().channel(`sos-${novoId()}`);
      for (const tb of ["sos_chamados", "sos_atualizacoes", "sos_posicoes", "sos_custos", "sos_reportes", "sos_solicitacoes"]) {
        canal.on("postgres_changes", { event: "*", schema: "public", table: tb }, adiar);
      }
      canal.subscribe();
      return () => { clearTimeout(t); sb().removeChannel(canal); };
    },
    async sair() { await sb().auth.signOut(); },
  };
}
