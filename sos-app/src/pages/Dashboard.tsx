import { useCallback, useMemo, useState, type ReactNode } from "react";
import { BarraFiltros } from "../components/BarraFiltros";
import { CardVeiculo } from "../components/CardVeiculo";
import { MapaOperacional } from "../components/MapaOperacional";
import { PainelMapa } from "../components/PainelMapa";
import { Bolinha, Vazio } from "../components/ui";
import { chamadoAberto, formatarPlaca } from "../domain/regras";
import { calcularIndicadores, JANELA_REPETICAO_DIAS } from "../lib/indicadores";
import { Area, BarrasH, Colunas, Medidor, Rosca } from "../components/graficos";
import { useChamadosVisiveis } from "../data/store";
import { useSOS } from "../data/store";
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

  // Indicadores respeitam filial, atendente, tipo, período e placa (não o status/alerta, que são os próprios cards).
  const base = useMemo(() => aplicarFiltros(visao, { ...f, situacao: "", nivel: "", todos: true }), [visao, f]);
  const k = contarOperacao(base);
  const lista = useMemo(() => aplicarFiltros(visao, f).sort(ordenarPorGravidade), [visao, f]);
  const selecionado = lista.find((v) => v.c.id === sel) ?? null;
  const aoSelecionar = useCallback((id: string | null) => setSel(id), []);

  const kpi = (rotulo: string, valor: number, filtro: Partial<Filtros>, classe = "") => {
    const ativo = Object.entries(filtro).every(([kk, vv]) => f[kk as keyof Filtros] === vv) && Object.keys(filtro).length > 0;
    return (
      <button className={`kpi ${classe}${ativo ? " ativo" : ""}`} onClick={() => mudar(ativo ? { situacao: "", nivel: "", todos: false } : { situacao: "", nivel: "", todos: false, ...filtro })}>
        <span className="kpi-valor">{valor}</span><span className="kpi-rotulo">{rotulo}</span>
      </button>
    );
  };

  const atendentes = dados.usuarios.filter((u) => u.atendente && u.ativo);

  const visiveis = useChamadosVisiveis();
  const [dias, setDias] = useState(() => Number(sessionStorage.getItem("dash-dias")) || 30);
  const [filialInd, setFilialInd] = useState(eu.perfil === "filial" ? eu.filial_id ?? "" : "");
  const ind = useMemo(() => calcularIndicadores(dados, {
    agora, dias, filial: filialInd || undefined, chamados: visiveis,
    veiculos: eu.perfil === "filial" ? dados.veiculos.filter((v) => v.filial_id === eu.filial_id) : dados.veiculos,
  }), [dados, agora, dias, filialInd, visiveis, eu]);
  const pct = (x: number) => `${(x * 100).toFixed(x >= 0.995 || x === 0 ? 0 : 1).replace(".", ",")}%`;
  const horas = (h: number | null) => (h == null ? "—" : h < 1 ? `${Math.round(h * 60)} min` : `${h.toFixed(1).replace(".", ",")} h`);

  return (
    <div className="pagina dashboard">
      <div className="pagina-topo">
        <h1>Dashboard {eu.perfil === "filial" && <small>· {dados.filiais.find((x) => x.id === eu.filial_id)?.nome}</small>}</h1>
        <div className="ind-controles" role="group" aria-label="Período dos indicadores">
          {[7, 30, 90].map((n) => (
            <button key={n} className={`seg${dias === n ? " ativo" : ""}`} aria-pressed={dias === n} onClick={() => { setDias(n); sessionStorage.setItem("dash-dias", String(n)); }}>{n} dias</button>
          ))}
          {eu.perfil !== "filial" && (
            <select aria-label="Filial dos indicadores" value={filialInd} onChange={(e) => setFilialInd(e.target.value)}>
              <option value="">Todas as filiais</option>{dados.filiais.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
            </select>
          )}
        </div>
      </div>

      <div className="painel-tech">
      <div className="tech-cab"><span className="tech-pulso" aria-hidden />CENTRO DE COMANDO · INDICADORES · {dias} DIAS{filialInd ? ` · ${dados.filiais.find((x) => x.id === filialInd)?.cidade ?? ""}` : ""}<span className="tech-hora">{agora.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span></div>
      <section className="ind-kpis" aria-label="Indicadores de gestão">
        <Tile rotulo="Disponibilidade da frota agora" valor={pct(ind.dispAgora)} medidor={ind.dispAgora} sub={`${ind.frota - ind.paradosAgora} de ${ind.frota} veículos rodando · ${ind.paradosAgora} parados`} tom={ind.dispAgora < 0.85 ? "ruim" : ind.dispAgora < 0.95 ? "medio" : "bom"} />
        <Tile rotulo={`Disponibilidade em ${dias} dias`} valor={pct(ind.dispPeriodo)} medidor={ind.dispPeriodo} sub="horas rodando ÷ horas totais da frota" tom={ind.dispPeriodo < 0.9 ? "ruim" : ind.dispPeriodo < 0.97 ? "medio" : "bom"} />
        <Tile rotulo="Equipe disponível agora" valor={`${ind.equipeLivre} de ${ind.equipeTotal}`} medidor={ind.equipeTotal ? ind.equipeLivre / ind.equipeTotal : 0} sub={`${ind.equipeTotal - ind.equipeLivre} consultor(es) em atendimento`} tom={ind.equipeLivre === 0 ? "ruim" : ind.equipeLivre / Math.max(1, ind.equipeTotal) < 0.4 ? "medio" : "bom"} />
        <Tile rotulo="Repetibilidade de falha" valor={pct(ind.repetibilidade)} medidor={ind.repetibilidade} sub={`${ind.repetidos} repetidos (mesma placa em ${JANELA_REPETICAO_DIAS} dias) · ${ind.placasReincidentes} placas reincidentes`} tom={ind.repetibilidade > 0.2 ? "ruim" : ind.repetibilidade > 0.1 ? "medio" : "bom"} />
        <Tile rotulo="Índice de falha" valor={ind.indiceFalha.toFixed(1).replace(".", ",")} sub={`quebras por 100 veículos · ${ind.chamadosPeriodo} chamados em ${dias} dias`} />
        <Tile rotulo="Tempo médio até liberar" valor={horas(ind.tempoMedioLiberarH)} sub="da abertura do chamado à liberação" />
      </section>

      <section className="graf-linha-2" aria-label="Evolução no período">
        <Painel titulo="Chamados por dia" dica={`abertos em cada dia · últimos ${dias} dias`}>
          <Colunas nome="chamados" pontos={ind.serie.map((p) => ({ rotulo: p.rotulo, valor: p.chamados }))} />
        </Painel>
        <Painel titulo="Disponibilidade da frota por dia" dica="% das horas em que a frota esteve rodando">
          <Area nome="Disponibilidade" min={0.8} pontos={ind.serie.map((p) => ({ rotulo: p.rotulo, valor: p.disp }))} />
        </Painel>
      </section>

      <section className="graf-linha-3" aria-label="Rankings">
        <Painel titulo="Problemas mais recorrentes" dica={`por tipo de ocorrência · ${dias} dias`}>
          <Rosca fatias={ind.problemasFatias} centro={String(ind.chamadosPeriodo)} rotuloCentro="chamados" />
        </Painel>
        <Painel titulo="Carros com mais quebras" dica={`chamados em ${dias} dias · laranja ↻ = falha repetida`}>
          <BarrasH mono formato={String} itens={ind.maisQuebras.map((x) => ({ ...x, nome: `${formatarPlaca(x.nome)}${x.repetido ? " ↻" : ""}`, destaque: x.repetido }))} />
        </Painel>
        <Painel titulo="Consultores que mais atuam" dica={`atendimentos em ${dias} dias · agora · tempo médio`}>
          <BarrasH formato={String} itens={ind.consultores.map((x) => ({ ...x, ponto: x.cor, extra: `${x.ativos ? `${x.ativos} em atendimento agora` : "livre agora"} · média ${horas(x.mediaH)}` }))} />
        </Painel>
        <Painel titulo="Filiais mais recorrentes" dica={`chamados em ${dias} dias`}>
          <Rosca fatias={ind.filiais} centro={String(ind.filiais.reduce((s, x) => s + x.valor, 0))} rotuloCentro="chamados" />
        </Painel>
        <Painel titulo="Disponibilidade por filial" dica={`% das horas rodando em ${dias} dias (escala de 0 a 100%)`}>
          <BarrasH max={1} formato={(n) => pct(n)} itens={ind.dispFilial.map((x) => ({ ...x, extra: `${Math.round(x.horas)} h paradas · ${x.frota} veículos`, destaque: x.valor < 0.95 }))} />
        </Painel>
        <Painel titulo="Disponibilidade por placa" dica="horas paradas no período (as piores)">
          <BarrasH mono formato={(n) => horas(n)} itens={ind.dispPlaca.map((x) => ({ ...x, nome: formatarPlaca(x.nome) }))} />
        </Painel>
      </section>

      </div>

      <div className="secao-topo secao-operacao"><h2>Operação agora</h2>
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
      </div>

      <section className="kpis" aria-label="Indicadores da operação">
        {kpi("Chamados abertos", k.abertos, {})}
        {kpi("Em atendimento", k.emAtendimento, { situacao: "em_atendimento" })}
        {kpi("Aguardando atendimento", k.aguardando, { situacao: "aguardando_atendimento" })}
        {kpi("Sem atualização", k.semAtualizacao, { nivel: "alerta" }, "kpi-alerta")}
        {kpi("Críticos", k.criticos, { nivel: "critico" }, "kpi-critico")}
        {kpi("Liberados", k.liberados, { situacao: "liberado" }, "kpi-ok")}
        {kpi("Finalizados", k.finalizados, { situacao: "encerrado" })}
      </section>

      <BarraFiltros f={f} mudar={mudar} limpar={limpar} />

      <section className="dash-cards" aria-label="Veículos em atendimento">
        <div className="secao-topo"><h2>Veículos ({lista.length})</h2><small>Contorno = atendente · selo = alerta de tempo · ✎ Report = escrever o andamento</small></div>
        {lista.length ? (
          <div className="grade-cards">{lista.map((v) => <CardVeiculo key={v.c.id} v={v} aoAbrir={(id) => irPara(`chamados/${id}`)} />)}</div>
        ) : <Vazio>Nenhum veículo com estes filtros.</Vazio>}
      </section>

      <section className="dash-mapa dash-mapa-fim" aria-label="Mapa operacional">
        <div className="secao-topo"><h2>Mapa operacional</h2><a href="#/mapa" className="btn btn-link">Tela cheia →</a></div>
        {lista.some((v) => v.posicao?.fonte === "demo") && <p className="nota-demo">Posições fictícias de demonstração.</p>}
        <div className="dash-mapa-area">
          <MapaOperacional itens={lista.filter((v) => v.situacao !== "encerrado")} selecionado={sel} aoSelecionar={aoSelecionar} altura="100%" />
          {selecionado && <PainelMapa v={selecionado} aoFechar={() => setSel(null)} />}
        </div>
      </section>
    </div>
  );
}

function Tile({ rotulo, valor, sub, tom, medidor }: { rotulo: string; valor: string; sub: string; tom?: "bom" | "medio" | "ruim"; medidor?: number }) {
  return (
    <div className={`ind-tile${tom ? ` tom-${tom}` : ""}${medidor != null ? " com-medidor" : ""}`}>
      <span className="ind-rotulo">{rotulo}</span>
      {medidor != null && <Medidor valor={medidor} tom={tom} rotulo={rotulo} />}
      <span className="ind-valor">{valor}{tom && <span className="ind-selo" aria-label={tom === "bom" ? "bom" : tom === "medio" ? "atenção" : "ruim"}>{tom === "bom" ? "●" : tom === "medio" ? "▲" : "■"}</span>}</span>
      <span className="ind-sub">{sub}</span>
    </div>
  );
}

function Painel({ titulo, dica, children }: { titulo: string; dica: string; children: ReactNode }) {
  return (
    <section className="info-bloco ind-painel">
      <h2>{titulo}</h2><small className="sub">{dica}</small>
      {children}
    </section>
  );
}
