import { useCallback, useMemo, useState, type ReactNode } from "react";
import { CardVeiculo } from "../components/CardVeiculo";
import { MapaOperacional } from "../components/MapaOperacional";
import { PainelMapa } from "../components/PainelMapa";
import { Bolinha, Vazio } from "../components/ui";
import { chamadoAberto, formatarPlaca } from "../domain/regras";
import { calcularIndicadores } from "../lib/indicadores";
import { mediaMovel, resumirPainel, variacao } from "../lib/painel";
import { moeda } from "../lib/formato";
import { BarraEtapas, BarrasH, LinhaMedia } from "../components/graficos";
import { useChamadosVisiveis, useSOS } from "../data/store";
import { irPara } from "../lib/rota";
import { aplicarFiltros, COR_SEM_RESPONSAVEL, ordenarPorGravidade, useFiltros, useVisao, type ChamadoVisao, type Filtros } from "../lib/visao";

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
  const { dados, eu, agora } = useSOS();
  const visao = useVisao();
  const { f, mudar, limpar } = useFiltros("dashboard");
  const [sel, setSel] = useState<string | null>(null);
  const aoSelecionar = useCallback((id: string | null) => setSel(id), []);
  const ehFilial = eu.perfil === "filial";

  // Um filtro só para a tela inteira: período (análise), filial, atendente e placa.
  const base = useMemo(() => aplicarFiltros(visao, { ...f, situacao: "", nivel: "", todos: true }), [visao, f]);
  const k = contarOperacao(base);
  const lista = useMemo(() => aplicarFiltros(visao, f).sort(ordenarPorGravidade), [visao, f]);
  const selecionado = lista.find((v) => v.c.id === sel) ?? null;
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
  const anterior = useMemo(() => calcularIndicadores(dados, { agora: new Date(agora.getTime() - dias * 86_400_000), dias, filial, chamados: chamadosFiltro, veiculos }), [dados, agora, dias, filial, chamadosFiltro, veiculos]);
  const doFiltro = useMemo(() => chamadosFiltro.filter((c) => !filial || c.filial_id === filial), [chamadosFiltro, filial]);
  const res = useMemo(() => resumirPainel(dados, { agora, dias, chamados: doFiltro }), [dados, agora, dias, doFiltro]);
  const serie = useMemo(() => { const m = mediaMovel(ind.serie.map((p) => p.chamados)); return ind.serie.map((p, i) => ({ rotulo: p.rotulo, valor: p.chamados, media: m[i] })); }, [ind.serie]);

  const horas = (h: number | null) => (h == null ? "—" : h < 1 ? `${Math.round(h * 60)} min` : `${h.toFixed(1).replace(".", ",")} h`);
  const pct = (x: number) => `${(x * 100).toFixed(x >= 0.995 || x === 0 ? 0 : 1).replace(".", ",")}%`;
  const mesPassado = new Date(agora.getFullYear(), agora.getMonth() - 1, 1).toLocaleDateString("pt-BR", { month: "long" });
  const filtrosAtivos = [f.filial, f.atendente, f.placa, f.situacao, f.nivel].filter(Boolean).length;
  const alternar = (filtro: Partial<Filtros>) => {
    const ativo = Object.entries(filtro).every(([kk, vv]) => f[kk as keyof Filtros] === vv);
    mudar({ situacao: "", nivel: "", todos: false, ...(ativo ? {} : filtro) });
  };
  const estaAtivo = (filtro: Partial<Filtros>) => Object.entries(filtro).every(([kk, vv]) => f[kk as keyof Filtros] === vv);

  return (
    <div className="pagina dashboard pn">
      <div className="pagina-topo pn-cab">
        <h1>Dashboard {ehFilial && <small>· {dados.filiais.find((x) => x.id === eu.filial_id)?.nome}</small>}</h1>
        <span className="pn-hora">Atualiza sozinho · {agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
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

      {/* Topo: como estamos agora */}
      <section className="kpis pn-kpis" aria-label="Como estamos agora">
        <button className={`kpi${!f.situacao && !f.nivel ? " ativo" : ""}`} onClick={() => mudar({ situacao: "", nivel: "", todos: false })}>
          <span className="kpi-rotulo">Chamados abertos</span><span className="kpi-valor">{k.abertos}</span>
          <span className="kpi-sub">{k.emAtendimento} em atendimento · {k.aguardando} aguardando</span>
        </button>
        <button className={`kpi${k.criticos > 0 ? " kpi-critico" : ""}${estaAtivo({ nivel: "critico" }) ? " ativo" : ""}`} onClick={() => alternar({ nivel: "critico" })}>
          <span className="kpi-rotulo">Críticos</span><span className="kpi-valor">{k.criticos}</span>
          <span className="kpi-sub">{k.criticos ? `sem atualização há mais de ${dados.config.limite_critico} min` : "nenhum agora"}</span>
        </button>
        <div className="kpi">
          <span className="kpi-rotulo">Tempo médio até liberar</span><span className="kpi-valor">{horas(ind.tempoMedioLiberarH)}</span>
          <Comparacao v={variacao(ind.tempoMedioLiberarH, anterior.tempoMedioLiberarH)} menorMelhor texto={`vs ${dias} dias anteriores`} />
        </div>
        {ehFilial ? (
          <div className="kpi">
            <span className="kpi-rotulo">Disponibilidade da frota</span><span className="kpi-valor">{pct(ind.dispAgora)}</span>
            <span className="kpi-sub">{ind.frota - ind.paradosAgora} de {ind.frota} veículos rodando</span>
          </div>
        ) : (
          <div className="kpi">
            <span className="kpi-rotulo">Custo do mês</span><span className="kpi-valor">{moedaCurta(res.custoMes)}</span>
            <Comparacao v={variacao(res.custoMes, res.custoMesAnterior)} menorMelhor texto={`vs ${mesPassado} (${moedaCurta(res.custoMesAnterior)})`} />
          </div>
        )}
        {ehFilial ? (
          <div className="kpi">
            <span className="kpi-rotulo">Chamados em {dias} dias</span><span className="kpi-valor">{ind.chamadosPeriodo}</span>
            <span className="kpi-sub">{ind.repetidos} repetidos na mesma placa</span>
          </div>
        ) : (
          <button className="kpi" onClick={() => irPara("financeiro")}>
            <span className="kpi-rotulo">Pagamentos pendentes</span><span className="kpi-valor">{res.pagamentosPendentes}</span>
            <span className="kpi-sub">{moeda(res.valorPendente)} aguardando o financeiro</span>
          </button>
        )}
      </section>

      {/* Meio: o que fazer */}
      <section className="pn-meio" aria-label="Fila de atenção e mapa">
        <div className="pn-fila">
          <div className="secao-topo">
            <h2>Fila de atenção ({lista.length})</h2>
            <div className="pn-chips" role="group" aria-label="Situação">
              {([["Em aberto", {}], ["Sem atualização", { nivel: "alerta" }], ["Aguardando", { situacao: "aguardando_atendimento" }], ["Liberados", { situacao: "liberado" }]] as [string, Partial<Filtros>][]).map(([nome, filtro]) => (
                <button key={nome} className={`seg${(Object.keys(filtro).length ? estaAtivo(filtro) : !f.situacao && !f.nivel) ? " ativo" : ""}`} onClick={() => (Object.keys(filtro).length ? alternar(filtro) : mudar({ situacao: "", nivel: "", todos: false }))}>{nome}</button>
              ))}
            </div>
          </div>
          <div className="legenda-atendentes" aria-label="Cores dos atendentes">
            {atendentes.map((u) => (
              <button key={u.id} className={`chip-atendente${f.atendente === u.id ? " ativo" : ""}`} style={{ borderColor: u.cor }} onClick={() => mudar({ atendente: f.atendente === u.id ? "" : u.id })}>
                <Bolinha cor={u.cor} />{u.nome}
              </button>
            ))}
            <button className={`chip-atendente${f.atendente === "_sem" ? " ativo" : ""}`} style={{ borderColor: COR_SEM_RESPONSAVEL, borderStyle: "dashed" }} onClick={() => mudar({ atendente: f.atendente === "_sem" ? "" : "_sem" })}>
              <Bolinha cor={COR_SEM_RESPONSAVEL} />Sem responsável
            </button>
          </div>
          {lista.length ? (
            <div className="grade-cards">{lista.map((v) => <CardVeiculo key={v.c.id} v={v} aoAbrir={(id) => irPara(`chamados/${id}`)} />)}</div>
          ) : <Vazio>Nenhum veículo com estes filtros.</Vazio>}
        </div>
        <aside className="dash-mapa pn-mapa" aria-label="Mapa operacional">
          <div className="secao-topo"><h2>Mapa</h2><a href="#/mapa" className="btn btn-link">Tela cheia →</a></div>
          {lista.some((v) => v.posicao?.fonte === "demo") && <p className="nota-demo">Posições fictícias de demonstração.</p>}
          <div className="dash-mapa-area">
            <MapaOperacional itens={lista.filter((v) => v.situacao !== "encerrado")} selecionado={sel} aoSelecionar={aoSelecionar} altura="100%" />
            {selecionado && <PainelMapa v={selecionado} aoFechar={() => setSel(null)} />}
          </div>
        </aside>
      </section>

      {/* Base: análise do período */}
      <div className="secao-topo pn-titulo-analise"><h2>Análise · últimos {dias} dias</h2><small>{ind.chamadosPeriodo} chamados no período</small></div>
      <section className="pn-analise" aria-label="Análise do período">
        <Painel titulo="Chamados por dia" dica="a linha verde é a média de 7 dias: mostra a tendência sem o sobe e desce diário" classe="pn-largo">
          <LinhaMedia nome="chamados" pontos={serie} />
        </Painel>
        <Painel titulo="Onde o tempo se perde" dica={`tempo médio em cada etapa · ${res.baseEtapas} chamado(s) liberado(s)`}>
          <BarraEtapas etapas={res.tempoEtapas} formato={horas} />
        </Painel>
        <Painel titulo="Chamados por filial" dica="da que mais abriu para a que menos abriu">
          <BarrasH formato={String} itens={res.filiais} />
        </Painel>
        <Painel titulo="Ocorrências que mais se repetem" dica="em verde, as que somam 80% dos chamados · % acumulado à direita">
          <div className="pareto">
            <BarrasH formato={String} itens={res.pareto.map((x, i) => ({ id: x.id, nome: x.nome, valor: x.valor, extra: `${pct(x.acumulado)} acumulado`, destaque: i === 0 || res.pareto[i - 1].acumulado < 0.8 }))} />
          </div>
        </Painel>
        <Painel titulo="Placas reincidentes" dica="2 ou mais chamados no período" classe="pn-inteiro">
          {res.reincidentes.length ? (
            <div className="tabela-rolagem">
              <table className="tabela pn-tabela">
                <thead><tr><th>Placa</th><th className="num">Chamados</th><th className="num">Custo</th><th>Último defeito</th><th>Filial</th><th>Último chamado</th></tr></thead>
                <tbody>
                  {res.reincidentes.map((r) => (
                    <tr key={r.placa} onClick={() => mudar({ placa: r.placa })} title="Filtrar o dashboard por esta placa">
                      <td className="mono forte">{formatarPlaca(r.placa)}</td><td className="num">{r.qtd}</td><td className="num">{r.custo ? moeda(r.custo) : "—"}</td>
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

const moedaCurta = (v: number) => (v >= 10_000 ? `R$ ${(v / 1000).toFixed(v >= 100_000 ? 0 : 1).replace(".", ",")} mil` : moeda(v));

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
