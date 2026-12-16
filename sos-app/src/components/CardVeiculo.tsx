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
import { useState } from "react";
import { useSOS } from "../data/store";
import { ModalReporteRapido } from "./ModalReporteRapido";

export function CardVeiculo({ v, aoAbrir }: { v: ChamadoVisao; aoAbrir: (id: string) => void }) {
  const { c, mon } = v;
  const parado = mon.nivel === "alerta" || mon.nivel === "critico";
  const { dados } = useSOS();
  const [reportando, setReportando] = useState(false);
  const qtdReportes = dados.reportes.filter((r) => r.placa === c.placa).length;
  return (
    <>
    <div role="button" tabIndex={0} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); aoAbrir(c.id); } }} className={`card-veiculo nivel-${mon.nivel}${parado ? " parado" : ""}`} style={{ "--cor-atendente": v.cor } as React.CSSProperties}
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
      <div className="cv-acoes">
        <button type="button" className="cv-btn-reporte" onClick={(e) => { e.stopPropagation(); setReportando(true); }}
          title="Escrever um reporte sobre esta placa" aria-label={`Reportar placa ${c.placa}`}>
          ✎ Reportar{qtdReportes > 0 && <span className="cv-qtd">{qtdReportes}</span>}
        </button>
        {c.demo && <span className="cv-demo" title="Dado fictício de demonstração">EXEMPLO</span>}
      </div>
    </div>
    {reportando && <ModalReporteRapido c={c} aoFechar={() => setReportando(false)} />}
    </>
  );
}
