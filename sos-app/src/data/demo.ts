// MODO DEMONSTRAÇÃO: dados fictícios guardados apenas neste navegador.
// Os dados ficam no localStorage e os anexos no IndexedDB. Aplica as mesmas regras do banco
// (domain/regras.ts) e grava auditoria e notificações como o banco faria.
import { aplicarAtualizacao, eventosDaMudanca, mensagemEvento, validarAtualizacao, type NovaAtualizacao } from "../domain/regras";
import type { Atualizacao, Chamado, Colecao, Config, Dados, Usuario } from "../domain/tipos";
import { CONFIG_PADRAO } from "../domain/tipos";
import { novoId, type Armazenamento, type NovoChamado } from "./armazenamento";
import { dadosDeExemplo } from "./exemplo";

const CHAVE = "gestao-sos-demo-v6";

export function lerDemo(): Dados {
  try {
    const t = localStorage.getItem(CHAVE);
    if (t) {
      const d = JSON.parse(t) as Dados; d.config = { ...CONFIG_PADRAO, ...d.config };
      d.usuarios.forEach((u) => { if (!u.login) u.login = u.id.replace(/^us-/, ""); });
      d.solicitacoes ??= [];
      if (!d.usuarios.some((u) => u.id === "us-gerente")) { const g = dadosDeExemplo().usuarios.find((u) => u.id === "us-gerente"); if (g) d.usuarios.push(g); }
      return d;
    }
  } catch { /* dados corrompidos: recria */ }
  const d = dadosDeExemplo();
  gravar(d);
  return d;
}
function gravar(d: Dados) { localStorage.setItem(CHAVE, JSON.stringify(d)); canal?.postMessage("mudou"); }
export function reiniciarDemo() { localStorage.removeItem(CHAVE); }

const canal = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("gestao-sos-demo") : null;

// ---- anexos no IndexedDB ----
function idb(): Promise<IDBDatabase> {
  return new Promise((ok, erro) => {
    const r = indexedDB.open("gestao-sos-demo", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("arquivos");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  });
}
async function idbPut(k: string, v: Blob) { const db = await idb(); return new Promise<void>((ok, erro) => { const t = db.transaction("arquivos", "readwrite"); t.objectStore("arquivos").put(v, k); t.oncomplete = () => ok(); t.onerror = () => erro(t.error); }); }
async function idbGet(k: string) { const db = await idb(); return new Promise<Blob | undefined>((ok, erro) => { const q = db.transaction("arquivos").objectStore("arquivos").get(k); q.onsuccess = () => ok(q.result); q.onerror = () => erro(q.error); }); }

export function criarDemo(usuario: Usuario): Armazenamento {
  let d = lerDemo();
  const agoraIso = () => new Date().toISOString();

  function auditar(acao: string, entidade: string, entidade_id: string, antes: unknown, depois: unknown) {
    d.auditoria.unshift({ id: novoId(), usuario_nome: usuario.nome, acao, entidade, entidade_id, antes, depois, criado_em: agoraIso() });
    if (d.auditoria.length > 3000) d.auditoria.length = 3000;
  }
  function notificar(antes: Chamado | null, depois: Chamado) {
    for (const ev of eventosDaMudanca(antes, depois)) {
      if (!d.config.whatsapp_eventos.includes(ev)) continue;
      const atendente = d.usuarios.find((x) => x.id === depois.atendente_id)?.nome;
      const filial = d.filiais.find((x) => x.id === depois.filial_id)?.nome;
      d.notificacoes.unshift({
        id: novoId(), evento: ev, chamado_id: depois.id, destino: d.config.whatsapp_destinos || "—", mensagem: mensagemEvento(ev, depois, { atendente, filial }),
        // No modo demonstração nunca há envio real.
        status: "nao_configurado", criado_em: agoraIso(), detalhe: "Modo demonstração: nenhuma mensagem é enviada.",
      });
    }
  }
  const lista = <T,>(col: Colecao) => d[col] as unknown as T[];

  return {
    modo: "demo",
    usuario,
    async carregar() { d = lerDemo(); return structuredClone(d); },
    async inserir<T extends { id: string }>(col: Colecao, row: Omit<T, "id"> & { id?: string }) {
      const novo = { ...row, id: row.id ?? novoId() } as unknown as T;
      lista<T>(col).unshift(novo);
      if (col !== "auditoria" && col !== "notificacoes") auditar("inserir", col, novo.id, null, novo);
      gravar(d);
      return novo;
    },
    async atualizar<T>(col: Colecao, id: string, patch: Partial<T>) {
      if (col === "atualizacoes" || col === "auditoria") throw new Error("Registros históricos não podem ser alterados.");
      const arr = lista<{ id: string }>(col);
      const i = arr.findIndex((x) => x.id === id);
      if (i < 0) throw new Error("Registro não encontrado.");
      const antes = arr[i];
      arr[i] = { ...antes, ...patch };
      auditar("alterar", col, id, antes, arr[i]);
      gravar(d);
      return arr[i] as unknown as T;
    },
    async remover(col: Colecao, id: string) {
      if (col === "atualizacoes" || col === "auditoria" || col === "chamados") throw new Error("Registros históricos não podem ser apagados.");
      const arr = lista<{ id: string }>(col);
      const i = arr.findIndex((x) => x.id === id);
      if (i < 0) return;
      auditar("excluir", col, id, arr[i], null);
      arr.splice(i, 1);
      gravar(d);
    },
    async excluirChamado(id: string, motivo: string) {
      if (usuario.perfil !== "supervisor" && usuario.perfil !== "adm") throw new Error("Só o supervisor e o administrador excluem O.S.");
      const c = d.chamados.find((x) => x.id === id);
      if (!c) throw new Error("O.S. não encontrada.");
      auditar("excluir", "chamados", id, { ...c, motivo_exclusao: motivo }, null);
      d.anexos = d.anexos.filter((x) => x.chamado_id !== id);
      d.custos = d.custos.filter((x) => x.chamado_id !== id);
      d.posicoes = d.posicoes.filter((x) => x.chamado_id !== id);
      d.notificacoes = d.notificacoes.filter((x) => x.chamado_id !== id);
      d.reportes.forEach((r) => { if (r.chamado_id === id) r.chamado_id = null; });
      d.atualizacoes = d.atualizacoes.filter((x) => x.chamado_id !== id);
      d.chamados = d.chamados.filter((x) => x.id !== id);
      gravar(d);
    },
    async salvarConfig(cfg: Config) {
      auditar("alterar", "config", "geral", d.config, cfg);
      d.config = cfg;
      gravar(d);
    },
    async abrirChamado(n: NovoChamado) {
      const agora = agoraIso();
      const numero = d.chamados.reduce((m, c) => Math.max(m, c.numero), 1000) + 1;
      const c: Chamado = { ...n, id: novoId(), numero, aberto_em: agora, aberto_por: usuario.id, etapa: "aberto", ultima_valida_em: agora,
        espera_ate: null, espera_motivo: null, liberado_em: null, encerrado_em: null, atendente_id: null };
      d.chamados.unshift(c);
      const primeiro: Atualizacao = { id: novoId(), chamado_id: c.id, tipo: "etapa", etapa: "aberto", descricao: `Chamado aberto: ${c.descricao}`, usuario_id: usuario.id,
        usuario_nome: usuario.nome, criado_em: agora, lat: c.lat, lng: c.lng, valida: true, corrige_id: null, espera_ate: null, atendente_id: null };
      d.atualizacoes.push(primeiro);
      auditar("inserir", "chamados", c.id, null, c);
      auditar("inserir", "atualizacoes", primeiro.id, null, primeiro);
      notificar(null, c);
      gravar(d);
      // A atribuição inicial (se houver) vira registro na linha do tempo, como qualquer troca de responsável.
      if (n.atendente_id) await this.registrarAtualizacao(c.id, { tipo: "atribuicao", atendente_id: n.atendente_id, descricao: "" });
      return structuredClone(d.chamados.find((x) => x.id === c.id)!);
    },
    async registrarAtualizacao(chamadoId: string, a: NovaAtualizacao) {
      const i = d.chamados.findIndex((x) => x.id === chamadoId);
      if (i < 0) throw new Error("Chamado não encontrado.");
      const antes = d.chamados[i];
      const erro = validarAtualizacao(antes, a);
      if (erro) throw new Error(erro);
      const agora = new Date();
      const { patch, valida, espera_ate } = aplicarAtualizacao(antes, a, d.config, agora);
      const descricao = a.tipo === "atribuicao" && !a.descricao.trim()
        ? `Responsável: ${d.usuarios.find((x) => x.id === a.atendente_id)?.nome ?? "sem responsável"}` : a.descricao;
      const reg: Atualizacao = { id: novoId(), chamado_id: chamadoId, tipo: a.tipo, etapa: a.etapa ?? null, descricao, usuario_id: usuario.id, usuario_nome: usuario.nome,
        criado_em: agora.toISOString(), lat: a.lat ?? null, lng: a.lng ?? null, valida, corrige_id: a.corrige_id ?? null, espera_ate, atendente_id: a.atendente_id ?? null };
      d.atualizacoes.push(reg);
      auditar("inserir", "atualizacoes", reg.id, null, reg); // igual ao gatilho do banco (sos_atualizacoes_aud)
      if (Object.keys(patch).length) {
        d.chamados[i] = { ...antes, ...patch };
        auditar("alterar", "chamados", chamadoId, antes, d.chamados[i]);
        notificar(antes, d.chamados[i]);
      }
      if (a.tipo === "correcao") auditar("corrigir", "atualizacoes", a.corrige_id!, d.atualizacoes.find((x) => x.id === a.corrige_id), reg);
      gravar(d);
      return { atualizacaoId: reg.id };
    },
    async enviarArquivo(file: File) {
      const caminho = `demo/${novoId()}/${file.name}`;
      await idbPut(caminho, file);
      return caminho;
    },
    async urlArquivo(caminho: string) {
      const b = await idbGet(caminho);
      return b ? URL.createObjectURL(b) : "";
    },
    assinar(aoMudar) {
      const h = () => aoMudar();
      canal?.addEventListener("message", h);
      return () => canal?.removeEventListener("message", h);
    },
    async sair() { /* nada a encerrar */ },
  };
}

// ---- senhas do modo demonstração (só neste navegador; guardadas como hash SHA-256) ----
const CHAVE_SENHAS = "gestao-sos-demo-senhas";
/** Senha inicial de todos os usuários fictícios da demonstração. */
export const SENHA_DEMO_PADRAO = "sos12345";
async function hash(txt: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("gestao-sos|" + txt));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("");
}
function lerSenhas(): Record<string, string> { try { return JSON.parse(localStorage.getItem(CHAVE_SENHAS) || "{}"); } catch { return {}; } }
export async function definirSenhaDemo(usuarioId: string, senha: string) {
  const s = lerSenhas(); s[usuarioId] = await hash(senha); localStorage.setItem(CHAVE_SENHAS, JSON.stringify(s));
}
export async function entrarDemo(login: string, senha: string): Promise<Usuario> {
  const l = login.trim().toLowerCase();
  const u = lerDemo().usuarios.find((x) => x.ativo && (x.login === l || x.email === l));
  const guardada = u ? lerSenhas()[u.id] : undefined;
  const ok = u && (guardada ? guardada === await hash(senha) : senha === SENHA_DEMO_PADRAO);
  if (!u || !ok) throw new Error("Usuário ou senha incorretos.");
  return u;
}
