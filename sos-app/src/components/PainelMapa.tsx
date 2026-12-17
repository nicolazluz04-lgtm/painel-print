import { nomeEtapa, formatarPlaca, NOME_SITUACAO } from "../domain/regras";
import { dataHora } from "../lib/formato";
import type { ChamadoVisao } from "../lib/visao";
import { irPara } from "../lib/rota";
import { Bolinha, PillAlerta } from "./ui";
import { FiguraVeiculo } from "./VehicleIcon";

export const NOME_FONTE: Record<string, string> = {
  gps: "Rastreador GPS", celular: "Celular da equipe SOS", manual: "Informada manualmente",
  demo: "FICTÍCIA (demonstração)", abertura: "Local informado na abertura",
};

/** Pequeno painel com os dados do veículo ao clicar no marcador. */
export function PainelMapa({ v, aoFechar }: { v: ChamadoVisao; aoFechar: () => void }) {
  const { c } = v;
  return (
    <aside className="painel-mapa" style={{ borderColor: v.cor }} aria-label={`Veículo ${c.placa}`}>
      <header>
        <strong className="cv-placa">{formatarPlaca(c.placa)}</strong>
        <PillAlerta nivel={v.mon.nivel} minutos={v.mon.minutosSemAtualizacao} espera={v.mon.emEsperaJustificada} />
        <button className="btn-icone" onClick={aoFechar} aria-label="Fechar painel">✕</button>
      </header>
      <div className="pm-desenho"><FiguraVeiculo desenho={v.tipoVeiculo?.desenho} largura={84} titulo={v.tipoVeiculo?.nome} /><span>{v.tipoVeiculo?.nome}</span></div>
      <dl className="pm-dados">
        <dt>OS</dt><dd>#{c.numero}</dd>
        <dt>Status</dt><dd>{NOME_SITUACAO[v.situacao]} · {nomeEtapa(c.etapa)}</dd>
        <dt>Filial de origem</dt><dd>{v.filial?.nome ?? "—"}</dd>
        <dt>Motorista</dt><dd>{c.motorista_nome || "—"}</dd>
        <dt>Atendente</dt><dd><Bolinha cor={v.cor} /> {v.atendente?.nome ?? "Sem responsável"}</dd>
        <dt>Localização</dt><dd>{c.local_descricao || "—"}{v.posicao && <small className="coord">{v.posicao.lat.toFixed(4)}, {v.posicao.lng.toFixed(4)}</small>}</dd>
        <dt>Posição atualizada</dt><dd>{v.posicao ? dataHora(v.posicao.quando) : "—"}</dd>
        <dt>Fonte da posição</dt><dd className={v.posicao?.fonte === "demo" ? "texto-demo" : ""}>{v.posicao ? NOME_FONTE[v.posicao.fonte] : "Sem posição"}</dd>
      </dl>
      <button className="btn btn-pri largo" onClick={() => irPara(`chamados/${c.id}`)}>Abrir atendimento completo</button>
    </aside>
  );
}
