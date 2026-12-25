// Estado do sistema na tela: dados carregados, relógio (para os alertas) e ações com checagem de permissão.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { monitorar } from "../domain/alertas";
import * as P from "../domain/permissoes";
import { formatarPlaca, mensagemEvento, nomeEtapa, normalizarPlaca, type NovaAtualizacao } from "../domain/regras";
import { liberacaoSemPagamento } from "../domain/liberacao";
import { atendenteMenosCarregado } from "../lib/kpis";
import type { Anexo, Chamado, Colecao, Config, Custo, Dados, EventoNotificacao, Notificacao, Posicao, Reporte, SolicitacaoExclusao, Usuario } from "../domain/tipos";
import { ErroPermissao, type Armazenamento, type NovoChamado } from "./armazenamento";

export interface Aviso { id: number; tipo: "ok" | "erro" | "info"; texto: string; }

interface Ctx {
  arm: Armazenamento;
  eu: Usuario;
  dados: Dados;
  agora: Date;
  avisos: Aviso[];
  /** Chamados que outra aba ou outra pessoa acabou de mudar (id → quando chegou), para o card piscar. */
  recentes: Record<string, number>;
  /** Última sincronização que veio de fora (outra aba/pessoa) e quantas chegaram nesta sessão. */
  sinc: { em: number; eventos: number };
  avisar(tipo: Aviso["tipo"], texto: string): void;
  recarregar(): Promise<void>;
  abrirChamado(c: NovoChamado, arquivos: File[]): Promise<Chamado>;
  registrar(chamado: Chamado, a: NovaAtualizacao, arquivos?: File[]): Promise<void>;
  lancarCusto(chamado: Chamado, c: Omit<Custo, "id" | "chamado_id" | "lancado_por" | "criado_em">): Promise<void>;
  reportar(r: Omit<Reporte, "id" | "usuario_id" | "usuario_nome" | "criado_em">, arquivos: File[]): Promise<Reporte>;
  registrarPosicao(chamado: Chamado, lat: number, lng: number, fonte: Posicao["fonte"]): Promise<void>;
  salvarCadastro<T extends { id: string }>(col: Colecao, row: Partial<T> & { id?: string }): Promise<void>;
  excluirCadastro(col: Colecao, id: string): Promise<void>;
  /** O.S.: só supervisor/administrador. */
  excluirChamado(c: Chamado, motivo: string): Promise<void>;
  /** Atendente pede a exclusão de uma O.S. ou cadastro, com o motivo. */
  solicitarExclusao(alvo: { tipo: string; id: string; nome: string }, motivo: string): Promise<void>;
  /** Supervisor/administrador aprova (exclui de fato) ou recusa o pedido. */
  decidirExclusao(s: SolicitacaoExclusao, aprovar: boolean, resposta: string): Promise<void>;
  salvarConfig(cfg: Config): Promise<void>;
  sair(): Promise<void>;
}

const Contexto = createContext<Ctx | null>(null);
export function useSOS() { const c = useContext(Contexto); if (!c) throw new Error("fora do provedor"); return c; }

const CADASTROS: Colecao[] = ["usuarios", "filiais", "motoristas", "marcas", "modelos", "tipos_veiculo", "veiculos", "tipos_ocorrencia", "categorias_despesa", "responsaveis"];

export function ProvedorSOS({ arm, dadosIniciais, aoSair, children }: { arm: Armazenamento; dadosIniciais: Dados; aoSair: () => void; children: ReactNode }) {
  const [dados, setDados] = useState(dadosIniciais);
  const [agora, setAgora] = useState(() => new Date());
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const seq = useRef(0);
  const eu = useMemo(() => dados.usuarios.find((u) => u.id === arm.usuario.id) ?? arm.usuario, [dados.usuarios, arm.usuario]);

  const avisar = useCallback((tipo: Aviso["tipo"], texto: string) => {
    const id = ++seq.current;
    setAvisos((a) => [...a, { id, tipo, texto }]);
    setTimeout(() => setAvisos((a) => a.filter((x) => x.id !== id)), tipo === "erro" ? 7000 : 3500);
  }, []);

  // Atualizações já vistas nesta aba: o que chegar de novo pelo canal veio de outra aba ou de outra pessoa.
  const conhecidas = useRef(new Set(dadosIniciais.atualizacoes.map((a) => a.id)));
  const euId = useRef(arm.usuario.id);
  const [recentes, setRecentes] = useState<Record<string, number>>({});
  const [sinc, setSinc] = useState({ em: Date.now(), eventos: 0 });
  const recarregar = useCallback(async () => {
    const d = await arm.carregar();
    d.atualizacoes.forEach((a) => conhecidas.current.add(a.id));
    setDados(d);
  }, [arm]);
  const recarregarDeFora = useCallback(async () => {
    const d = await arm.carregar();
    const novas = d.atualizacoes.filter((a) => !conhecidas.current.has(a.id));
    novas.forEach((a) => conhecidas.current.add(a.id));
    setDados(d);
    setSinc((s) => ({ em: Date.now(), eventos: s.eventos + 1 }));
    if (!novas.length) return;
    const agoraMs = Date.now();
    setRecentes((r) => { const n = { ...r }; for (const a of novas) n[a.chamado_id] = agoraMs; return n; });
    setTimeout(() => setRecentes((r) => Object.fromEntries(Object.entries(r).filter(([, t]) => t > Date.now() - 6000))), 6500);
    const deOutros = novas.filter((a) => a.usuario_id !== euId.current);
    const txt = (a: (typeof novas)[number]) => {
      const placa = formatarPlaca(d.chamados.find((c) => c.id === a.chamado_id)?.placa ?? "");
      const o = a.tipo === "etapa" && a.etapa ? `→ ${nomeEtapa(a.etapa)}` : a.tipo === "atribuicao" ? "novo responsável" : a.descricao.slice(0, 60);
      return `${a.usuario_nome}: ${placa} ${o}`;
    };
    if (deOutros.length === 1) avisar("info", txt(deOutros[0]));
    else if (deOutros.length > 1) avisar("info", `${deOutros.length} atualizações de outras pessoas (última: ${txt(deOutros[deOutros.length - 1])})`);
  }, [arm, avisar]);

  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), 30_000);
    const parar = arm.assinar(() => { recarregarDeFora().catch(() => {}); });
    return () => { clearInterval(t); parar(); };
  }, [arm, recarregarDeFora]);

  // Modo demonstração: o navegador do supervisor faz o papel do agendador do banco (sos_verificar_alertas).
  useEffect(() => {
    if (arm.modo !== "demo" || !P.ehGestor(eu)) return;
    const novos = dados.chamados.flatMap((c) => {
      const m = monitorar(c, dados.config, agora);
      const ev: EventoNotificacao | null = m.nivel === "critico" ? "chamado_critico" : m.nivel === "alerta" ? "sem_atualizacao" : null;
      if (!ev || !dados.config.whatsapp_eventos.includes(ev)) return [];
      const ref = Math.max(Date.parse(c.ultima_valida_em), c.espera_ate ? Date.parse(c.espera_ate) : 0);
      if (dados.notificacoes.some((n) => n.chamado_id === c.id && n.evento === ev && Date.parse(n.criado_em) >= ref)) return [];
      return [{ ev, c }];
    });
    if (!novos.length) return;
    (async () => {
      for (const { ev, c } of novos) {
        await arm.inserir<Notificacao>("notificacoes", { evento: ev, chamado_id: c.id, destino: dados.config.whatsapp_destinos || "—", mensagem: mensagemEvento(ev, c),
          status: "nao_configurado", criado_em: new Date().toISOString(), detalhe: "Modo demonstração: nenhuma mensagem é enviada." });
      }
      await recarregar();
    })().catch(() => {});
  }, [agora, arm, eu.perfil]); // eslint-disable-line react-hooks/exhaustive-deps

  async function enviarAnexos(arquivos: File[], vinculo: Partial<Pick<Anexo, "chamado_id" | "atualizacao_id" | "reporte_id">>) {
    for (const f of arquivos) {
      const caminho = await arm.enviarArquivo(f);
      await arm.inserir<Anexo>("anexos", { chamado_id: vinculo.chamado_id ?? null, atualizacao_id: vinculo.atualizacao_id ?? null, reporte_id: vinculo.reporte_id ?? null,
        nome: f.name, mime: f.type, tamanho: f.size, caminho, enviado_por: eu.nome, criado_em: new Date().toISOString() });
    }
  }

  const ctx: Ctx = {
    arm, eu, dados, agora, avisos, recentes, sinc, avisar, recarregar,
    async abrirChamado(c, arquivos) {
      if (!P.podeAbrirChamado(eu, c.filial_id)) throw new ErroPermissao("A filial só abre chamados dos próprios veículos.");
      if (c.atendente_id && eu.perfil === "filial") c = { ...c, atendente_id: null };
      // Distribuição automática: sem responsável escolhido, vai para o atendente com menos chamados em andamento.
      if (!c.atendente_id && eu.perfil !== "filial" && dados.config.distribuicao_automatica) {
        const quem = atendenteMenosCarregado(dados.usuarios, dados.chamados);
        if (quem) { c = { ...c, atendente_id: quem.id }; avisar("ok", `Distribuído automaticamente para ${quem.nome} (menos chamados em andamento).`); }
      }
      const novo = await arm.abrirChamado({ ...c, placa: normalizarPlaca(c.placa) });
      if (arquivos.length) await enviarAnexos(arquivos, { chamado_id: novo.id });
      await recarregar();
      return novo;
    },
    async registrar(chamado, a, arquivos = []) {
      const pode = a.tipo === "observacao" || a.tipo === "correcao" ? P.podeObservar(eu, chamado)
        : a.tipo === "atribuicao" ? P.podeAtribuir(eu, chamado, a.atendente_id ?? null)
        : P.podeAtualizarChamado(eu, chamado);
      if (!pode) throw new ErroPermissao();
      if (liberacaoSemPagamento(a)) throw new Error("Informe a forma de pagamento (Faturado ou PIX) para liberar o veículo.");
      const { atualizacaoId } = await arm.registrarAtualizacao(chamado.id, a);
      if (a.lat != null && a.lng != null && a.tipo !== "observacao") {
        await arm.inserir<Posicao>("posicoes", { chamado_id: chamado.id, placa: chamado.placa, lat: a.lat, lng: a.lng, fonte: "celular", registrado_em: new Date().toISOString(), usuario_nome: eu.nome }).catch(() => {});
      }
      if (arquivos.length) await enviarAnexos(arquivos, { chamado_id: chamado.id, atualizacao_id: atualizacaoId });
      await recarregar();
    },
    async lancarCusto(chamado, c) {
      if (!P.podeLancarCusto(eu, chamado)) throw new ErroPermissao();
      if (!(c.valor >= 0)) throw new Error("Valor inválido.");
      await arm.inserir<Custo>("custos", { ...c, chamado_id: chamado.id, lancado_por: eu.nome, criado_em: new Date().toISOString() });
      await recarregar();
    },
    async reportar(r, arquivos) {
      if (P.somenteLeitura(eu)) throw new ErroPermissao();
      const novo = await arm.inserir<Reporte>("reportes", { ...r, placa: normalizarPlaca(r.placa), usuario_id: eu.id, usuario_nome: eu.nome, criado_em: new Date().toISOString() });
      if (arquivos.length) await enviarAnexos(arquivos, { reporte_id: novo.id, chamado_id: r.chamado_id });
      await recarregar();
      return novo;
    },
    async registrarPosicao(chamado, lat, lng, fonte) {
      if (!P.podeAtualizarChamado(eu, chamado)) throw new ErroPermissao();
      await arm.inserir<Posicao>("posicoes", { chamado_id: chamado.id, placa: chamado.placa, lat, lng, fonte, registrado_em: new Date().toISOString(), usuario_nome: eu.nome });
      await recarregar();
    },
    async salvarCadastro(col, row) {
      if (!P.podeEditarCadastros(eu, col) || !CADASTROS.includes(col)) throw new ErroPermissao();
      if (row.id && (dados[col] as { id: string }[]).some((x) => x.id === row.id)) await arm.atualizar(col, row.id, row);
      else await arm.inserir(col, row as never);
      await recarregar();
    },
    async excluirCadastro(col, id) {
      if (!P.podeExcluir(eu) || !CADASTROS.includes(col)) throw new ErroPermissao();
      await arm.remover(col, id);
      await recarregar();
    },
    async excluirChamado(c, motivo) {
      if (!P.podeExcluir(eu)) throw new ErroPermissao("Só o supervisor e o administrador excluem O.S.");
      if (!motivo.trim()) throw new Error("Informe o motivo da exclusão.");
      await arm.excluirChamado(c.id, motivo.trim());
      await recarregar();
    },
    async solicitarExclusao(alvo, motivo) {
      if (!P.podeSolicitarExclusao(eu)) throw new ErroPermissao();
      if (!motivo.trim()) throw new Error("Informe o motivo do pedido de exclusão.");
      if (dados.solicitacoes.some((x) => x.alvo_id === alvo.id && x.status === "pendente")) throw new Error("Já existe um pedido de exclusão pendente para este item.");
      await arm.inserir<SolicitacaoExclusao>("solicitacoes", { alvo_tipo: alvo.tipo, alvo_id: alvo.id, alvo_nome: alvo.nome, motivo: motivo.trim(),
        solicitado_por: eu.id, solicitado_nome: eu.nome, criado_em: new Date().toISOString(), status: "pendente", decidido_por: null, decidido_nome: "", decidido_em: null, resposta: "" });
      await recarregar();
    },
    async decidirExclusao(sol, aprovar, resposta) {
      if (!P.podeExcluir(eu)) throw new ErroPermissao();
      if (sol.status !== "pendente") throw new Error("Este pedido já foi decidido.");
      if (!aprovar && !resposta.trim()) throw new Error("Diga por que o pedido foi recusado.");
      if (aprovar) {
        const motivo = `Pedido de ${sol.solicitado_nome}: ${sol.motivo}${resposta.trim() ? ` · ${resposta.trim()}` : ""}`;
        if (sol.alvo_tipo === "chamado") {
          if (dados.chamados.some((x) => x.id === sol.alvo_id)) await arm.excluirChamado(sol.alvo_id, motivo);
        } else if (CADASTROS.includes(sol.alvo_tipo as Colecao)) {
          if ((dados[sol.alvo_tipo as Colecao] as { id: string }[]).some((x) => x.id === sol.alvo_id)) await arm.remover(sol.alvo_tipo as Colecao, sol.alvo_id);
        } else throw new Error("Tipo de item desconhecido.");
      }
      await arm.atualizar<SolicitacaoExclusao>("solicitacoes", sol.id, { status: aprovar ? "aprovada" : "recusada", decidido_por: eu.id, decidido_nome: eu.nome,
        decidido_em: new Date().toISOString(), resposta: resposta.trim() });
      await recarregar();
    },
    async salvarConfig(cfg) {
      if (!P.podeConfigurar(eu)) throw new ErroPermissao();
      await arm.salvarConfig(cfg);
      await recarregar();
    },
    async sair() { await arm.sair(); aoSair(); },
  };
  return <Contexto.Provider value={ctx}>{children}</Contexto.Provider>;
}

/** Chamados que o usuário logado enxerga (mesma regra do RLS). */
export function useChamadosVisiveis() {
  const { dados, eu } = useSOS();
  return useMemo(() => dados.chamados.filter((c) => P.podeVerChamado(eu, c)), [dados.chamados, eu]);
}
