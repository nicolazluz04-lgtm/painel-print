import { useMemo, useState } from "react";
import { BarraFiltros } from "../components/BarraFiltros";
import { CardVeiculo } from "../components/CardVeiculo";
import { Bolinha, PillAlerta, Vazio } from "../components/ui";
import { formatarDuracao } from "../domain/alertas";
import { formatarPlaca, nomeEtapa, NOME_SITUACAO } from "../domain/regras";
import { useSOS } from "../data/store";
import { dataHora } from "../lib/formato";
import { irPara } from "../lib/rota";
import { aplicarFiltros, ordenarPorGravidade, useFiltros, useVisao } from "../lib/visao";

const PRIORIDADE = { baixa: "Baixa", media: "Média", alta: "Alta", urgente: "Urgente" };

export function Chamados() {
  const visao = useVisao();
  const { dados } = useSOS();
  const { f, mudar, limpar } = useFiltros("chamados");
  const [modo, setModo] = useState<"tabela" | "cards">(() => (sessionStorage.getItem("chamados-modo") as "tabela") || "tabela");
  const lista = useMemo(() => aplicarFiltros(visao, f).sort((a, b) => b.c.numero - a.c.numero), [visao, f]);
  const trocar = (m: typeof modo) => { setModo(m); sessionStorage.setItem("chamados-modo", m); };
  return (
    <div className="pagina">
      <div className="pagina-topo">
        <h1>Chamados SOS <small>({lista.length})</small></h1>
        <div className="alternador" role="group" aria-label="Exibição">
          <button className={modo === "tabela" ? "ativo" : ""} onClick={() => trocar("tabela")}>Tabela</button>
          <button className={modo === "cards" ? "ativo" : ""} onClick={() => trocar("cards")}>Cards</button>
        </div>
      </div>
      <BarraFiltros f={f} mudar={mudar} limpar={limpar} campos={["filial", "atendente", "situacao", "tipo", "nivel", "periodo", "placa", "todos"]} />
      {!lista.length ? <Vazio>Nenhum chamado com estes filtros.</Vazio> : modo === "cards" ? (
        <div className="grade-cards">{[...lista].sort(ordenarPorGravidade).map((v) => <CardVeiculo key={v.c.id} v={v} aoAbrir={(id) => irPara(`chamados/${id}`)} />)}</div>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead><tr><th>Nº</th><th>Placa</th><th>Filial</th><th>Ocorrência</th><th>Atendente</th><th>Etapa</th><th>Status</th><th>Prioridade</th><th>Aberto em</th><th>Total</th><th>Alerta</th></tr></thead>
            <tbody>
              {lista.map((v) => (
                <tr key={v.c.id} onClick={() => irPara(`chamados/${v.c.id}`)} className="clicavel" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && irPara(`chamados/${v.c.id}`)}>
                  <td className="mono">#{v.c.numero}{v.c.demo && <span className="mini-demo" title="Fictício">EX</span>}</td>
                  <td className="mono forte">{formatarPlaca(v.c.placa)}</td>
                  <td>{v.filial?.nome ?? "—"}</td>
                  <td>{v.ocorrencia?.nome ?? "—"}</td>
                  <td><Bolinha cor={v.cor} /> {v.atendente?.nome ?? <em>sem responsável</em>}</td>
                  <td>{nomeEtapa(v.c.etapa)}</td>
                  <td>{NOME_SITUACAO[v.situacao]}</td>
                  <td><span className={`prio prio-${v.c.prioridade}`}>{PRIORIDADE[v.c.prioridade]}</span></td>
                  <td>{dataHora(v.c.aberto_em)}</td>
                  <td>{formatarDuracao(v.mon.minutosTotal)}</td>
                  <td><PillAlerta nivel={v.mon.nivel} minutos={v.mon.minutosSemAtualizacao} espera={v.mon.emEsperaJustificada} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dados.chamados.some((c) => c.demo) && <p className="nota-demo">Chamados marcados "EX" são exemplos fictícios.</p>}
    </div>
  );
}

export { PRIORIDADE };
