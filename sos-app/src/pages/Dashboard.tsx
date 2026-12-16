import { useCallback, useMemo, useState } from "react";
import { BarraFiltros } from "../components/BarraFiltros";
import { CardVeiculo } from "../components/CardVeiculo";
import { MapaOperacional } from "../components/MapaOperacional";
import { PainelMapa } from "../components/PainelMapa";
import { Bolinha, Vazio } from "../components/ui";
import { chamadoAberto } from "../domain/regras";
import { useSOS } from "../data/store";
import { irPara } from "../lib/rota";
import { aplicarFiltros, COR_SEM_RESPONSAVEL, ordenarPorGravidade, useFiltros, useVisao, type ChamadoVisao, type Filtros } from "../lib/visao";

export function calcularIndicadores(lista: ChamadoVisao[]) {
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
  const { dados, eu } = useSOS();
  const visao = useVisao();
  const { f, mudar, limpar } = useFiltros("dashboard");
  const [sel, setSel] = useState<string | null>(null);

  // Indicadores respeitam filial, atendente, tipo, período e placa (não o status/alerta, que são os próprios cards).
  const base = useMemo(() => aplicarFiltros(visao, { ...f, situacao: "", nivel: "", todos: true }), [visao, f]);
  const k = calcularIndicadores(base);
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
  return (
    <div className="pagina dashboard">
      <div className="pagina-topo">
        <h1>Dashboard {eu.perfil === "filial" && <small>· {dados.filiais.find((x) => x.id === eu.filial_id)?.nome}</small>}</h1>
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

      <section className="kpis" aria-label="Indicadores">
        {kpi("Chamados abertos", k.abertos, {})}
        {kpi("Em atendimento", k.emAtendimento, { situacao: "em_atendimento" })}
        {kpi("Aguardando atendimento", k.aguardando, { situacao: "aguardando_atendimento" })}
        {kpi("Sem atualização", k.semAtualizacao, { nivel: "alerta" }, "kpi-alerta")}
        {kpi("Críticos", k.criticos, { nivel: "critico" }, "kpi-critico")}
        {kpi("Liberados", k.liberados, { situacao: "liberado" }, "kpi-ok")}
        {kpi("Finalizados", k.finalizados, { situacao: "encerrado" })}
      </section>

      <BarraFiltros f={f} mudar={mudar} limpar={limpar} />

      <div className="dash-corpo">
        <section className="dash-cards" aria-label="Veículos em atendimento">
          <div className="secao-topo"><h2>Veículos ({lista.length})</h2><small>Contorno = atendente · selo = alerta de tempo</small></div>
          {lista.length ? (
            <div className="grade-cards">{lista.map((v) => <CardVeiculo key={v.c.id} v={v} aoAbrir={(id) => irPara(`chamados/${id}`)} />)}</div>
          ) : <Vazio>Nenhum veículo com estes filtros.</Vazio>}
        </section>
        <section className="dash-mapa" aria-label="Mapa">
          <div className="secao-topo"><h2>Mapa</h2><a href="#/mapa" className="btn btn-link">Abrir mapa completo →</a></div>
          {lista.some((v) => v.posicao?.fonte === "demo") && <p className="nota-demo">Posições fictícias de demonstração.</p>}
          <div className="dash-mapa-area">
            <MapaOperacional itens={lista.filter((v) => v.situacao !== "encerrado")} selecionado={sel} aoSelecionar={aoSelecionar} altura="100%" />
            {selecionado && <PainelMapa v={selecionado} aoFechar={() => setSel(null)} />}
          </div>
        </section>
      </div>
    </div>
  );
}
