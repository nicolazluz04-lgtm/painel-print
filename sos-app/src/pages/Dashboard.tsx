import { useMemo, useState, type ReactNode } from "react";
import { chamadoAberto, formatarPlaca } from "../domain/regras";
import { podeAtribuir, podeVerTela } from "../domain/permissoes";
import { farol, fmtH, gerarSugestoes, metasDe, temposOperacao, type Farol, type Sugestao } from "../lib/kpis";
import { irParaAtendimento } from "./Atendimento";
import { ListaMensagens, mensagensRecentes } from "../components/Mensagens";
import { calcularIndicadores } from "../lib/indicadores";
import { mediaMovel, resumirPainel, variacao } from "../lib/painel";
import { BarraEtapas, BarrasH, LinhaMedia } from "../components/graficos";
import { useChamadosVisiveis, useSOS } from "../data/store";
import { aplicarFiltros, useFiltros, useVisao, type ChamadoVisao } from "../lib/visao";

export function contarOperacao(lista: ChamadoVisao[]) {
  const abertos = lista.filter((v) => chamadoAberto(v.c));
  const ativos = abertos.filter((v) => v.situacao !== "liberado");
  return {
    abertos: abertos.length,
    emAtendimento: ativos.filter((v) => v.situacao === "em_atendimento" || v.situacao === "aguardando_peca").length,
    aguardando: ativos.filter((v) => v.situacao === "aguardando_atendimento").length,
    semAtualizacao: ativos.filter((v) => v.mon.nivel === "alerta" || v.mon.nivel === "critico").length,
    criticos: ativos.filter((v) => v.mon.nivel === "critico").length,
    liberados: lista.filter((v) => v.situacao === "liberado").length,
    finalizados: lista.filter((v) => v.situacao === "encerrado").length,
  };
}

export function Dashboard() {
  const { dados, eu, agora, registrar, avisar } = useSOS();
  const visao = useVisao();
  const { f, mudar, limpar } = useFiltros("dashboard");
  const ehFilial = eu.perfil === "filial";
  const metas = metasDe(dados.config);

  // Um filtro só para a tela inteira: período, filial, atendente e placa.
  const base = useMemo(() => aplicarFiltros(visao, { ...f, situacao: "", nivel: "", todos: true }), [visao, f]);
  const k = contarOperacao(base);
  const ativos = base.filter((v) => chamadoAberto(v.c) && v.situacao !== "liberado");
  const semResp = ativos.filter((v) => !v.c.atendente_id).length;
  const carregados = ativos.filter((v) => v.c.carga === "carregado").length;
  const atendentes = dados.usuarios.filter((u) => u.atendente && u.ativo);

  const visiveis = useChamadosVisiveis();
  const [dias, setDias] = useState(() => Number(sessionStorage.getItem("dash-dias")) || 30);
  const chamadosFiltro = useMemo(() => {
    const placa = f.placa.replace(/[^A-Z0-9]/gi, "").toUpperCase();
    return visiveis.filter((c) =>
      (!f.atendente || (f.atendente === "_sem" ? !c.atendente_id : c.atendente_id === f.atendente)) &&
      (!placa || c.placa.replace(/[^A-Z0-9]/gi, "").toUpperCase().includes(placa)));
  }, [visiveis, f.atendente, f.placa]);
  const filial = ehFilial ? eu.filial_id ?? undefined : f.filial || undefined;
  const veiculos = ehFilial ? dados.veiculos.filter((v) => v.filial_id === eu.filial_id) : dados.veiculos;
  const ind = useMemo(() => calcularIndicadores(dados, { agora, dias, filial, chamados: chamadosFiltro, veiculos }), [dados, agora, dias, filial, chamadosFiltro, veiculos]);
  const antes = useMemo(() => new Date(agora.getTime() - dias * 86_400_000), [agora, dias]);
  const anterior = useMemo(() => calcularIndicadores(dados, { agora: antes, dias, filial, chamados: chamadosFiltro, veiculos }), [dados, antes, dias, filial, chamadosFiltro, veiculos]);
  const doFiltro = useMemo(() => chamadosFiltro.filter((c) => !filial || c.filial_id === filial), [chamadosFiltro, filial]);
  const res = useMemo(() => resumirPainel(dados, { agora, dias, chamados: doFiltro }), [dados, agora, dias, doFiltro]);
  const opT = { metas, limiteCriticoMin: dados.config.limite_critico };
  const tempos = useMemo(() => temposOperacao(dados.atualizacoes, doFiltro, { agora, dias, ...opT }), [dados.atualizacoes, doFiltro, agora, dias, metas, dados.config.limite_critico]); // eslint-disable-line react-hooks/exhaustive-deps
  const temposAnt = useMemo(() => temposOperacao(dados.atualizacoes, doFiltro, { agora: antes, dias, ...opT }), [dados.atualizacoes, doFiltro, antes, dias, metas, dados.config.limite_critico]); // eslint-disable-line react-hooks/exhaustive-deps
  const serie = useMemo(() => { const m = mediaMovel(ind.serie.map((p) => p.chamados)); return ind.serie.map((p, i) => ({ rotulo: p.rotulo, valor: p.chamados, media: m[i] })); }, [ind.serie]);

  const sugestoes = useMemo(() => gerarSugestoes({
    agora, dias, metas, limiteCriticoMin: dados.config.limite_critico, limiteAtencaoMin: dados.config.limite_atencao,
    chamados: doFiltro, anteriores: doFiltro.filter((c) => c.etapa !== "cancelado" && Date.parse(c.aberto_em) >= antes.getTime() - dias * 86_400_000 && Date.parse(c.aberto_em) < antes.getTime()),
    criticos: ativos.filter((v) => v.mon.nivel === "critico").map((v) => v.c), usuarios: dados.usuarios, tiposOcorrencia: dados.tipos_ocorrencia,
    ind, tempos, res, podeAtribuir: podeAtribuir(eu), podeConfigurar: podeVerTela(eu, "configuracoes"),
  }), [agora, dias, metas, dados, doFiltro, antes, ativos, ind, tempos, res, eu]); // eslint-disable-line react-hooks/exhaustive-deps

  const [aplicando, setAplicando] = useState("");
  const [abaSug, setAbaSug] = useState<"acoes" | "mensagens">("acoes");
  const mensagens = useMemo(() => mensagensRecentes(dados, base.map((v) => v.c), agora.getTime()), [dados, base, agora]);
  async function executar(s: Sugestao) {
    const a = s.acao; if (!a) return;
    if (a.tipo === "atendimento") return irParaAtendimento({ ...a.filtro, filial: f.filial });
    if (a.tipo === "placa") return mudar({ placa: a.placa });
    setAplicando(s.id);
    try {
      const nome = dados.usuarios.find((u) => u.id === a.atendente)?.nome ?? "";
      for (const id of a.chamados) {
        const c = dados.chamados.find((x) => x.id === id);
        if (c && !c.atendente_id) await registrar(c, { tipo: "atribuicao", atendente_id: a.atendente, descricao: "Atribuição automática sugerida pelo Dashboard (atendente com menos chamados em andamento)" });
      }
      avisar("ok", `${a.chamados.length} chamado(s) atribuído(s) a ${nome}.`);
    } catch (e) { avisar("erro", (e as Error).message); } finally { setAplicando(""); }
  }

  const pct = (x: number) => `${(x * 100).toFixed(x >= 0.995 || x === 0 ? 0 : 1).replace(".", ",")}%`;
  const pctN = (x: number | null) => (x == null ? "—" : `${x.toFixed(x >= 99.5 || x === 0 ? 0 : 1).replace(".", ",")}%`);
  const filtrosAtivos = [f.filial, f.atendente, f.placa].filter(Boolean).length;
  const filtroAt = { filial: f.filial, atendente: f.atendente, placa: f.placa };

  const kpis: KpiDef[] = [
    { id: "resposta", grupo: "Velocidade", nome: "Tempo de resposta", desc: "abertura até equipe acionada ou responsável", valor: tempos.respostaMin == null ? "—" : `${Math.round(tempos.respostaMin)} min`,
      farol: farol(tempos.respostaMin, metas.resposta_min, true), meta: `meta ≤ ${metas.resposta_min} min`, v: variacao(tempos.respostaMin, temposAnt.respostaMin), menorMelhor: true, base: tempos.baseResposta },
    { id: "chegada", grupo: "Velocidade", nome: "Tempo até o atendimento no local", desc: "abertura até chegada/serviço começar", valor: fmtH(tempos.chegadaH),
      farol: farol(tempos.chegadaH, metas.chegada_h, true), meta: `meta ≤ ${fmtH(metas.chegada_h)}`, v: variacao(tempos.chegadaH, temposAnt.chegadaH), menorMelhor: true, base: tempos.baseChegada },
    { id: "liberar", grupo: "Velocidade", nome: "Tempo até liberar (MTTR)", desc: "abertura até veículo liberado", valor: fmtH(tempos.liberarH),
      farol: farol(tempos.liberarH, metas.liberar_h, true), meta: `meta ≤ ${fmtH(metas.liberar_h)}`, v: variacao(tempos.liberarH, temposAnt.liberarH), menorMelhor: true, base: tempos.baseLiberar },
    { id: "sla", grupo: "Velocidade", nome: "Liberados no prazo (SLA)", desc: `liberados em até ${fmtH(metas.liberar_h)}`, valor: pctN(tempos.slaPct),
      farol: farol(tempos.slaPct, metas.sla_pct, false, true), meta: `meta ≥ ${metas.sla_pct}%`, v: variacao(tempos.slaPct, temposAnt.slaPct), base: tempos.baseLiberar },
    { id: "disp", grupo: "Frota", nome: "Disponibilidade da frota", desc: "horas rodando ÷ horas totais no período", valor: pct(ind.dispPeriodo),
      farol: farol(ind.dispPeriodo * 100, metas.disponibilidade_pct, false, true), meta: `meta ≥ ${metas.disponibilidade_pct}%`, v: variacao(ind.dispPeriodo, anterior.dispPeriodo) },
    { id: "reinc", grupo: "Frota", nome: "Reincidência (30 dias)", desc: `chamados da mesma placa em 30 dias · ${ind.placasReincidentes} placa(s)`, valor: pct(ind.repetibilidade),
      farol: farol(ind.repetibilidade * 100, metas.reincidencia_pct, true, true), meta: `meta ≤ ${metas.reincidencia_pct}%`, v: variacao(ind.repetibilidade, anterior.repetibilidade), menorMelhor: true },
    { id: "falha", grupo: "Frota", nome: "Índice de falha", desc: `chamados por 100 veículos · ${ind.chamadosPeriodo} chamados`, valor: ind.indiceFalha.toFixed(1).replace(".", ","),
      farol: "neutro", meta: "acompanhar a tendência", v: variacao(ind.indiceFalha, anterior.indiceFalha), menorMelhor: true },
    { id: "criticos", grupo: "Disciplina", nome: "Chamados que ficaram críticos", desc: `sem atualização por mais de ${dados.config.limite_critico} min · ${tempos.ficaramCriticos} de ${tempos.baseCriticos}`, valor: pctN(tempos.criticosPct),
      farol: farol(tempos.criticosPct, metas.criticos_pct, true, true), meta: `meta ≤ ${metas.criticos_pct}%`, v: variacao(tempos.criticosPct, temposAnt.criticosPct), menorMelhor: true },
  ];
  const resumoFarol = { verde: kpis.filter((x) => x.farol === "verde").length, amarelo: kpis.filter((x) => x.farol === "amarelo").length, vermelho: kpis.filter((x) => x.farol === "vermelho").length };

  return (
    <div className="pagina dashboard pn">
      <div className="pagina-topo pn-cab">
        <h1>Dashboard {ehFilial && <small>· {dados.filiais.find((x) => x.id === eu.filial_id)?.nome}</small>}</h1>
        <span className="pn-hora">Indicadores calculados sozinhos · {agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
      </div>

      <div className="pn-filtros" role="search" aria-label="Filtros do dashboard">
        <div className="pn-periodo" role="group" aria-label="Período da análise">
          {[7, 30, 90].map((n) => (
            <button key={n} className={`seg${dias === n ? " ativo" : ""}`} aria-pressed={dias === n} onClick={() => { setDias(n); sessionStorage.setItem("dash-dias", String(n)); }}>{n} dias</button>
          ))}
        </div>
        {!ehFilial && (
          <select aria-label="Filial" value={f.filial} onChange={(e) => mudar({ filial: e.target.value })}>
            <option value="">Todas as filiais</option>{dados.filiais.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        )}
        <select aria-label="Atendente" value={f.atendente} onChange={(e) => mudar({ atendente: e.target.value })}>
          <option value="">Todos os atendentes</option><option value="_sem">Sem responsável</option>
          {atendentes.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
        </select>
        <input type="search" className="filtro-placa" placeholder="Placa" aria-label="Placa" value={f.placa} onChange={(e) => mudar({ placa: e.target.value.toUpperCase() })} />
        {filtrosAtivos > 0 && <button className="btn btn-link" onClick={limpar}>Limpar filtros ({filtrosAtivos})</button>}
      </div>

      {/* Agora: tempo real (clicar abre o Atendimento filtrado) */}
      <section className="kpis pn-kpis" aria-label="Operação agora">
        <button className="kpi" onClick={() => irParaAtendimento(filtroAt)}>
          <span className="kpi-rotulo">Veículos parados agora</span><span className="kpi-valor">{ativos.length}</span>
          <span className="kpi-sub">{k.emAtendimento} em atendimento · {k.aguardando} aguardando</span>
        </button>
        <button className={`kpi${k.criticos > 0 ? " kpi-critico" : ""}`} onClick={() => irParaAtendimento({ ...filtroAt, nivel: "critico" })}>
          <span className="kpi-rotulo">Críticos agora</span><span className="kpi-valor">{k.criticos}</span>
          <span className="kpi-sub">{k.criticos ? `sem atualização há mais de ${dados.config.limite_critico} min` : "nenhum agora"}</span>
        </button>
        <button className={`kpi${semResp > 0 ? " kpi-atencao" : ""}`} onClick={() => irParaAtendimento({ ...filtroAt, atendente: "_sem" })}>
          <span className="kpi-rotulo">Sem responsável</span><span className="kpi-valor">{semResp}</span>
          <span className="kpi-sub">{dados.config.distribuicao_automatica ? "distribuição automática ligada" : "distribuição automática desligada"}</span>
        </button>
        <button className={`kpi${carregados > 0 ? " kpi-atencao" : ""}`} onClick={() => irParaAtendimento(filtroAt)}>
          <span className="kpi-rotulo">Carregados parados</span><span className="kpi-valor">{carregados}</span>
          <span className="kpi-sub">carga em risco: prioridade</span>
        </button>
        <div className="kpi">
          <span className="kpi-rotulo">Disponibilidade agora</span><span className="kpi-valor">{pct(ind.dispAgora)}</span>
          <span className="kpi-sub">{ind.frota - ind.paradosAgora} de {ind.frota} veículos rodando</span>
        </div>
      </section>

      <section className="pn-metas-area">
        <div className="pn-metas" aria-label="Indicadores do período com meta">
          <div className="secao-topo">
            <h2>Indicadores · últimos {dias} dias</h2>
            <small className="pn-farol-resumo"><i className="farol verde" /> {resumoFarol.verde} na meta <i className="farol amarelo" /> {resumoFarol.amarelo} perto <i className="farol vermelho" /> {resumoFarol.vermelho} fora</small>
          </div>
          <div className="pn-kpi-grade">
            {kpis.map((x) => (
              <div key={x.id} className={`kpi-meta farol-${x.farol}`} data-kpi={x.id}>
                <span className="kpi-grupo">{x.grupo}</span>
                <span className="kpi-rotulo"><i className={`farol ${x.farol}`} aria-label={NOME_FAROL[x.farol]} />{x.nome}</span>
                <span className="kpi-valor">{x.valor}</span>
                <span className="kpi-meta-txt">{x.meta}{x.base != null ? ` · ${x.base} chamado(s)` : ""}</span>
                <Comparacao v={x.v} menorMelhor={x.menorMelhor} texto={`vs ${dias} dias anteriores`} />
                <small className="kpi-desc">{x.desc}</small>
              </div>
            ))}
          </div>
        </div>
        <aside className="pn-sugestoes" aria-label="Sugestões automáticas">
          <div className="secao-topo"><h2>Sugestões automáticas</h2></div>
          <div className="sug-abas" role="tablist" aria-label="Tipo de sugestão">
            <button role="tab" aria-selected={abaSug === "acoes"} className={abaSug === "acoes" ? "ativo" : ""} onClick={() => setAbaSug("acoes")}>Ações <b>{sugestoes.filter((x) => x.nivel !== "ok").length}</b></button>
            <button role="tab" aria-selected={abaSug === "mensagens"} className={abaSug === "mensagens" ? "ativo" : ""} onClick={() => setAbaSug("mensagens")}>Mensagens por etapa <b>{mensagens.length}</b></button>
          </div>
          {abaSug === "mensagens" ? <ListaMensagens itens={mensagens} /> : <>
          <ul>
            {sugestoes.map((s) => (
              <li key={s.id} className={`sug sug-${s.nivel}`}>
                <strong>{s.titulo}</strong><span>{s.texto}</span>
                {s.acao && <button className="btn btn-sec btn-mini" disabled={aplicando === s.id} onClick={() => executar(s)}>{aplicando === s.id ? "Aplicando…" : s.acao.rotulo}</button>}
              </li>
            ))}
          </ul>
          {podeVerTela(eu, "configuracoes") && <a href="#/configuracoes" className="btn btn-link">Ajustar metas e automações →</a>}
          </>}
        </aside>
      </section>

      {/* Análise do período */}
      <div className="secao-topo pn-titulo-analise"><h2>Análise · últimos {dias} dias</h2><small>{ind.chamadosPeriodo} chamados no período</small></div>
      <section className="pn-analise" aria-label="Análise do período">
        <Painel titulo="Chamados por dia" dica="a linha verde é a média de 7 dias: mostra a tendência sem o sobe e desce diário" classe="pn-largo">
          <LinhaMedia nome="chamados" pontos={serie} />
        </Painel>
        <Painel titulo="Onde o tempo se perde" dica={`tempo médio em cada etapa · ${res.baseEtapas} chamado(s) liberado(s)`}>
          <BarraEtapas etapas={res.tempoEtapas} formato={fmtH} />
        </Painel>
        <Painel titulo="Chamados por filial" dica="da que mais abriu para a que menos abriu">
          <BarrasH formato={String} itens={res.filiais} />
        </Painel>
        <Painel titulo="Ocorrências que mais se repetem" dica="em verde, as que somam 80% dos chamados · % acumulado à direita">
          <div className="pareto">
            <BarrasH formato={String} itens={res.pareto.map((x, i) => ({ id: x.id, nome: x.nome, valor: x.valor, extra: `${pct(x.acumulado)} acumulado`, destaque: i === 0 || res.pareto[i - 1].acumulado < 0.8 }))} />
          </div>
        </Painel>
        <Painel titulo="Disponibilidade por filial" dica="da pior para a melhor no período">
          <BarrasH formato={(v) => pct(v)} itens={ind.dispFilial.map((x) => ({ id: x.id, nome: x.nome, valor: x.valor, extra: x.extra }))} />
        </Painel>
        <Painel titulo="Atendentes" dica="chamados no período · em andamento agora · tempo médio até liberar">
          <div className="tabela-rolagem">
            <table className="tabela pn-tabela">
              <thead><tr><th>Atendente</th><th className="num">No período</th><th className="num">Agora</th><th className="num">Até liberar</th></tr></thead>
              <tbody>{ind.consultores.map((c) => (
                <tr key={c.id} onClick={() => mudar({ atendente: c.id })} title="Filtrar o dashboard por este atendente">
                  <td><i className="bolinha" style={{ background: c.cor }} /> {c.nome}</td><td className="num">{c.valor}</td><td className="num">{c.ativos}</td><td className="num">{fmtH(c.mediaH)}</td>
                </tr>))}</tbody>
            </table>
          </div>
        </Painel>
        <Painel titulo="Placas reincidentes" dica="2 ou mais chamados no período" classe="pn-inteiro">
          {res.reincidentes.length ? (
            <div className="tabela-rolagem">
              <table className="tabela pn-tabela">
                <thead><tr><th>Placa</th><th className="num">Chamados</th><th>Último defeito</th><th>Filial</th><th>Último chamado</th></tr></thead>
                <tbody>
                  {res.reincidentes.map((r) => (
                    <tr key={r.placa} onClick={() => mudar({ placa: r.placa })} title="Filtrar o dashboard por esta placa">
                      <td className="mono forte">{formatarPlaca(r.placa)}</td><td className="num">{r.qtd}</td>
                      <td>{r.ultimoDefeito}</td><td>{r.filial}</td><td>{new Date(r.ultimoEm).toLocaleDateString("pt-BR")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="sub">Nenhuma placa com mais de um chamado no período.</p>}
        </Painel>
      </section>
    </div>
  );
}

interface KpiDef { id: string; grupo: string; nome: string; desc: string; valor: string; farol: Farol; meta: string; v: number | null; menorMelhor?: boolean; base?: number }
const NOME_FAROL: Record<Farol, string> = { verde: "na meta", amarelo: "perto da meta", vermelho: "fora da meta", neutro: "sem meta" };

/** Seta de comparação: verde quando melhora, vermelho quando piora. */
function Comparacao({ v, texto, menorMelhor }: { v: number | null; texto: string; menorMelhor?: boolean }) {
  if (v == null) return <span className="kpi-sub">sem base de comparação</span>;
  const melhor = menorMelhor ? v < 0 : v > 0;
  const igual = Math.abs(v) < 0.005;
  return (
    <span className="kpi-sub">
      <b className={igual ? "" : melhor ? "cmp-bom" : "cmp-ruim"}>{igual ? "=" : v > 0 ? "▲" : "▼"} {Math.abs(Math.round(v * 100))}%</b> {texto}
    </span>
  );
}

function Painel({ titulo, dica, classe = "", children }: { titulo: string; dica: string; classe?: string; children: ReactNode }) {
  return (
    <section className={`info-bloco ind-painel ${classe}`}>
      <h2>{titulo}</h2><small className="sub">{dica}</small>
      {children}
    </section>
  );
}
