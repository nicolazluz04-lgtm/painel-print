// Card compacto do veículo em atendimento (item 4).
// Contorno inteiro = cor do atendente responsável. Alerta = selo próprio (cor e forma diferentes) no topo
// e faixa no rodapé, para nunca se confundir com a cor do atendente.
import { formatarDuracao } from "../domain/alertas";
import { nomeEtapa } from "../domain/regras";
import { km } from "../lib/formato";
import type { ChamadoVisao } from "../lib/visao";
import { PillAlerta } from "./ui";
import { VehicleIcon } from "./VehicleIcon";
import { formatarPlaca } from "../domain/regras";

export function CardVeiculo({ v, aoAbrir }: { v: ChamadoVisao; aoAbrir: (id: string) => void }) {
  const { c, mon } = v;
  const parado = mon.nivel === "alerta" || mon.nivel === "critico";
  return (
    <button className={`card-veiculo nivel-${mon.nivel}${parado ? " parado" : ""}`} style={{ "--cor-atendente": v.cor } as React.CSSProperties}
      onClick={() => aoAbrir(c.id)} aria-label={`Chamado ${c.numero}, placa ${c.placa}, ${mon.nivel}`} data-placa={c.placa}>
      <div className="cv-topo">
        <span className="cv-placa">{formatarPlaca(c.placa)}</span>
        <PillAlerta nivel={mon.nivel} minutos={mon.minutosSemAtualizacao} espera={mon.emEsperaJustificada} />
      </div>
      <div className="cv-meio">
        <span className="cv-desenho" title={v.tipoVeiculo?.nome}><VehicleIcon desenho={v.tipoVeiculo?.desenho} largura={58} titulo={v.tipoVeiculo?.nome} /></span>
        <dl className="cv-dados">
          <div><dt>OS</dt><dd>#{c.numero}</dd></div>
          <div><dt>Filial</dt><dd title={v.filial?.nome}>{v.filial?.cidade || v.filial?.nome || "—"}</dd></div>
          <div><dt>KM</dt><dd>{km(c.km)}</dd></div>
        </dl>
      </div>
      <dl className="cv-linhas">
        <div><dt>Motorista</dt><dd title={c.motorista_nome}>{c.motorista_nome || "—"}</dd></div>
        <div><dt>Atendente</dt><dd className="cv-atendente"><span className="bolinha" style={{ background: v.cor }} />{v.atendente?.nome ?? "Sem responsável"}</dd></div>
        <div><dt>Andamento</dt><dd title={nomeEtapa(c.etapa)}>{nomeEtapa(c.etapa)}</dd></div>
      </dl>
      <div className="cv-tempos">
        <span title="Tempo total do chamado">⏱ {formatarDuracao(mon.minutosTotal)}</span>
        <span className="cv-sem-atual" title="Tempo desde a última atualização operacional válida">
          {mon.nivel === "liberado" ? "✓ liberado" : mon.emEsperaJustificada ? "⏸ espera justificada" : `↻ ${formatarDuracao(mon.minutosSemAtualizacao)} sem atualização`}
        </span>
      </div>
      {c.demo && <span className="cv-demo" title="Dado fictício de demonstração">EXEMPLO</span>}
    </button>
  );
}
