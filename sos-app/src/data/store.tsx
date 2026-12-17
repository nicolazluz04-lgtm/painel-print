// Estado do sistema na tela: dados carregados, relógio (para os alertas) e ações com checagem de permissão.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { monitorar } from "../domain/alertas";
import * as P from "../domain/permissoes";
import { mensagemEvento, normalizarPlaca, type NovaAtualizacao } from "../domain/regras";
import type { Anexo, Chamado, Colecao, Config, Custo, Dados, EventoNotificacao, Notificacao, Pagamento, Posicao, Reporte, Usuario } from "../domain/tipos";
import { transicaoPagamento, validarPagamento, vencimentoFaturado, type AcaoPagamento, type DocsPagamento, type NovoPagamento } from "../domain/financeiro";
import { ErroPermissao, type Armazenamento, type NovoChamado } from "./armazenamento";

export interface Aviso { id: number; tipo: "ok" | "erro" | "info"; texto: string; }

interface Ctx {
  arm: Armazenamento;
  eu: Usuario;
  dados: Dados;
  agora: Date;
  avisos: Aviso[];
  avisar(tipo: Aviso["tipo"], texto: string): void;
  recarregar(): Promise<void>;
  abrirChamado(c: NovoChamado, arquivos: File[]): Promise<Chamado>;
  registrar(chamado: Chamado, a: NovaAtualizacao, arquivos?: File[]): Promise<void>;
  lancarCusto(chamado: Chamado, c: Omit<Custo, "id" | "chamado_id" | "lancado_por" | "criado_em">): Promise<void>;
  reportar(r: Omit<Reporte, "id" | "usuario_id" | "usuario_nome" | "criado_em">, arquivos: File[]): Promise<Reporte>;
  solicitarPagamento(chamado: Chamado, p: NovoPagamento, arquivos: File[]): Promise<Pagamento>;
  decidirPagamento(p: Pagamento, acao: AcaoPagamento, motivo: string, arquivos: File[], pagoEm?: string, docs?: DocsPagamento): Promise<void>;
  registrarPosicao(chamado: Chamado, lat: number, lng: number, fonte: Posicao["fonte"]): Promise<void>;
  salvarCadastro<T extends { id: string }>(col: Colecao, row: Partial<T> & { id?: string }): Promise<void>;
  excluirCadastro(col: Colecao, id: string): Promise<void>;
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

  const recarregar = useCallback(async () => { setDados(await arm.carregar()); }, [arm]);

  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), 30_000);
    const parar = arm.assinar(() => { recarregar().catch(() => {}); });
    return () => { clearInterval(t); parar(); };
  }, [arm, recarregar]);

  // Modo demonstração: o navegador do supervisor faz o papel do agendador do banco (sos_verificar_alertas).
  useEffect(() => {
    if (arm.modo !== "demo" || eu.perfil !== "supervisor") return;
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

  async function enviarAnexos(arquivos: File[], vinculo: Partial<Pick<Anexo, "chamado_id" | "atualizacao_id" | "reporte_id" | "pagamento_id" | "documento">>) {
    for (const f of arquivos) {
      const caminho = await arm.enviarArquivo(f);
      await arm.inserir<Anexo>("anexos", { chamado_id: vinculo.chamado_id ?? null, atualizacao_id: vinculo.atualizacao_id ?? null, reporte_id: vinculo.reporte_id ?? null,
        ...(vinculo.pagamento_id ? { pagamento_id: vinculo.pagamento_id } : {}), ...(vinculo.documento ? { documento: vinculo.documento } : {}), nome: f.name, mime: f.type, tamanho: f.size, caminho, enviado_por: eu.nome, criado_em: new Date().toISOString() });
    }
  }

  const ctx: Ctx = {
    arm, eu, dados, agora, avisos, avisar, recarregar,
    async abrirChamado(c, arquivos) {
      if (!P.podeAbrirChamado(eu, c.filial_id)) throw new ErroPermissao("A filial só abre chamados dos próprios veículos.");
      if (c.atendente_id && eu.perfil === "filial") c = { ...c, atendente_id: null };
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
      const novo = await arm.inserir<Reporte>("reportes", { ...r, placa: normalizarPlaca(r.placa), usuario_id: eu.id, usuario_nome: eu.nome, criado_em: new Date().toISOString() });
      if (arquivos.length) await enviarAnexos(arquivos, { reporte_id: novo.id, chamado_id: r.chamado_id });
      await recarregar();
      return novo;
    },
    async solicitarPagamento(chamado, p, arquivos) {
      if (!P.podeSolicitarPagamento(eu, chamado)) throw new Error("Só quem atende o chamado (ou o supervisor) pede o pagamento.");
      const erroP = validarPagamento(p);
      if (erroP) throw new Error(erroP);
      if (p.faturado) p = { ...p, vencimento: vencimentoFaturado(p.dias_faturado!), pix_tipo: null, pix_chave: "" };
      else p = { ...p, vencimento: null, dias_faturado: null };
      const numero = dados.pagamentos.reduce((m, x) => Math.max(m, x.numero), 500) + 1; // no banco o número vem da sequência
      const novo = await arm.inserir<Pagamento>("pagamentos", {
        ...p, numero, chamado_id: chamado.id, placa: chamado.placa, solicitante_id: eu.id, solicitante_nome: eu.nome, criado_em: new Date().toISOString(),
        status: "pendente", decidido_por: null, decidido_em: null, motivo: "", pago_em: null, custo_id: null,
      });
      if (arquivos.length) await enviarAnexos(arquivos, { chamado_id: chamado.id, pagamento_id: novo.id });
      // fica na linha do tempo como observação (não mexe no relógio de alerta)
      await arm.registrarAtualizacao(chamado.id, { tipo: "observacao", descricao: `Enviado para pagamento (#${novo.numero}): ${p.prestador_nome}, ${p.faturado ? `faturado ${p.dias_faturado} dias` : `PIX ${p.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`}` });
      await recarregar();
      return novo;
    },
    async decidirPagamento(p, acao, motivo, arquivos, pagoEm, docs) {
      if (!P.podeDecidirPagamento(eu)) throw new ErroPermissao();
      const novo = transicaoPagamento(p.status, acao, motivo);
      if (!["aprovado", "pago", "recusado"].includes(novo)) throw new Error(novo);
      if (novo === "pago") {
        // comprovante de pagamento e nota fiscal: sem os dois, fica pendente
        const ja = dados.anexos.filter((a) => a.pagamento_id === p.id);
        const tem = (d: "comprovante" | "nota_fiscal") => ja.some((a) => a.documento === d) || (docs?.[d]?.length ?? 0) > 0;
        const falta = [!tem("comprovante") && "o comprovante de pagamento", !tem("nota_fiscal") && "a nota fiscal"].filter(Boolean);
        if (falta.length) throw new Error(`Anexe ${falta.join(" e ")}. Sem isso o pagamento fica pendente.`);
        if (!(p.valor > 0) && !((docs?.valor ?? 0) > 0)) throw new Error("Informe o valor pago (está na nota fiscal).");
        for (const d of ["comprovante", "nota_fiscal"] as const) if (docs?.[d]?.length) await enviarAnexos(docs[d]!, { chamado_id: p.chamado_id, pagamento_id: p.id, documento: d });
        if (!(p.valor > 0)) p = { ...p, valor: docs!.valor! };
      }
      const agoraIso = new Date().toISOString();
      const patch: Partial<Pagamento> = { status: novo as Pagamento["status"], decidido_por: eu.nome, decidido_em: agoraIso, motivo: motivo.trim(), ...(novo === "pago" ? { valor: p.valor } : {}) };
      // data em que o dinheiro saiu (hoje ou um dia anterior; nunca no futuro)
      const dataPago = pagoEm && pagoEm < agoraIso.slice(0, 10) ? new Date(pagoEm + "T12:00:00").toISOString() : agoraIso;
      if (novo === "pago") patch.pago_em = dataPago;
      if (novo === "pago" && arm.modo === "demo") { // no banco quem lança o custo é o gatilho de sos_pagamentos
        // o pagamento vira custo do chamado, para entrar nos relatórios
        const custo = await arm.inserir<Custo>("custos", { chamado_id: p.chamado_id, categoria_id: p.categoria_id, descricao: `${p.servico} (pagamento #${p.numero})`,
          fornecedor: p.prestador_nome, valor: p.valor, data: dataPago.slice(0, 10), lancado_por: eu.nome, criado_em: agoraIso });
        patch.custo_id = custo.id;
      }
      await arm.atualizar<Pagamento>("pagamentos", p.id, patch);
      if (arquivos.length) await enviarAnexos(arquivos, { chamado_id: p.chamado_id, pagamento_id: p.id });
      // fica também na linha do tempo do chamado (observação: não mexe no relógio de alerta)
      const txt = novo === "pago" ? `Pagamento #${p.numero} confirmado: ${p.prestador_nome}, ${p.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}, pago em ${new Date(dataPago).toLocaleDateString("pt-BR")}`
        : novo === "aprovado" ? `Pagamento #${p.numero} aprovado (${p.prestador_nome})` : `Pagamento #${p.numero} recusado: ${motivo.trim()}`;
      await arm.registrarAtualizacao(p.chamado_id, { tipo: "observacao", descricao: motivo.trim() && novo !== "recusado" ? `${txt}. ${motivo.trim()}` : txt });
      await recarregar();
    },
    async registrarPosicao(chamado, lat, lng, fonte) {
      if (!P.podeAtualizarChamado(eu, chamado)) throw new ErroPermissao();
      await arm.inserir<Posicao>("posicoes", { chamado_id: chamado.id, placa: chamado.placa, lat, lng, fonte, registrado_em: new Date().toISOString(), usuario_nome: eu.nome });
      await recarregar();
    },
    async salvarCadastro(col, row) {
      if (!P.podeEditarCadastros(eu) || !CADASTROS.includes(col)) throw new ErroPermissao();
      if (row.id && (dados[col] as { id: string }[]).some((x) => x.id === row.id)) await arm.atualizar(col, row.id, row);
      else await arm.inserir(col, row as never);
      await recarregar();
    },
    async excluirCadastro(col, id) {
      if (!P.podeEditarCadastros(eu) || !CADASTROS.includes(col)) throw new ErroPermissao();
      await arm.remover(col, id);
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
