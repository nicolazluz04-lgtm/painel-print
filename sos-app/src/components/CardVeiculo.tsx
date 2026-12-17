// Card compacto do veículo em atendimento (item 4).
// Contorno inteiro = cor do atendente responsável. Alerta = selo próprio (cor e forma diferentes) no topo
// e faixa no rodapé, para nunca se confundir com a cor do atendente.
import { NOME_CARGA } from "../domain/tipos";
import { formatarDuracao } from "../domain/alertas";
import { nomeEtapa } from "../domain/regras";
import type { ChamadoVisao } from "../lib/visao";
import { PillAlerta } from "./ui";
import { textoDefeito } from "../domain/defeitos";
import { FiguraVeiculo } from "./VehicleIcon";
import { dataHoraCurta, km } from "../lib/formato";
import { faseDoCard, FASES_CARD, formatarPlaca } from "../domain/regras";
import { podeAtualizarChamado, podeSolicitarPagamento } from "../domain/permissoes";
import { ModalSolicitarPagamento } from "./Pagamentos";
import { NOME_STATUS_PAGAMENTO } from "../domain/financeiro";
import { Modal } from "./ui";
import { useState } from "react";
import { useSOS } from "../data/store";
import { ModalReporteRapido } from "./ModalReporteRapido";

export function CardVeiculo({ v, aoAbrir }: { v: ChamadoVisao; aoAbrir: (id: string) => void }) {
  const { c, mon } = v;
  const parado = mon.nivel === "alerta" || mon.nivel === "critico";
  const { dados, eu } = useSOS();
  const [reportando, setReportando] = useState(false);
  const [mudarPara, setMudarPara] = useState<number | null>(null);
  const [pagando, setPagando] = useState(false);
  const pagto = dados.pagamentos.filter((p) => p.chamado_id === c.id).sort((a, b) => b.criado_em.localeCompare(a.criado_em))[0];
  const pagAtivo = !!pagto && pagto.status !== "recusado";
  const podePagar = podeSolicitarPagamento(eu, c) && !pagAtivo && c.etapa !== "encerrado";
  const fase = faseDoCard(c.etapa);
  // Passos do card: Aberto → Aguard. prestador → Em serviço → Pagamento → Liberado
  const passos = [...FASES_CARD.slice(0, 3), { id: "pagamento", nome: "Pagamento", curto: "Pagamento" }, FASES_CARD[3]];
  const atual = fase === 3 ? 4 : pagAtivo ? 3 : fase;
  const podeMudar = podeAtualizarChamado(eu, c) && c.etapa !== "encerrado" && c.etapa !== "cancelado";
  const qtdReportes = dados.reportes.filter((r) => r.placa === c.placa).length;
  return (
    <>
    <div role="button" tabIndex={0} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); aoAbrir(c.id); } }} className={`card-veiculo nivel-${mon.nivel}${parado ? " parado" : ""}${c.carga === "carregado" ? " carregado" : ""}`} style={{ "--cor-atendente": v.cor } as React.CSSProperties}
      onClick={() => aoAbrir(c.id)} aria-label={`Chamado ${c.numero}, placa ${c.placa}, ${mon.nivel}`} data-placa={c.placa}>
      <div className="cv-topo">
        <span className="cv-os">OS #{c.numero}</span>
        <PillAlerta nivel={mon.nivel} minutos={mon.minutosSemAtualizacao} espera={mon.emEsperaJustificada} />
      </div>
      <div className="cv-palco">
        <span className="cv-desenho"><FiguraVeiculo desenho={v.tipoVeiculo?.desenho} largura={104} titulo={v.tipoVeiculo?.nome} /></span>
        <div className="cv-placa-bloco">
          <span className="cv-rot">Placa</span>
          <span className="cv-placa">{formatarPlaca(c.placa)}</span>
          {c.carga ? <span className={`tag-carga ${c.carga}`}>{c.carga === "carregado" ? "⚠ " : ""}{NOME_CARGA[c.carga]}</span> : <span className="tag-carga sem">carga?</span>}
          <span className="cv-modelo" title={c.modelo}>{[c.modelo, c.marca].filter(Boolean).join(" | ") || v.tipoVeiculo?.nome || "—"}</span>
        </div>
      </div>
      <div className="cv-relogio">
        <span className="cv-rot">{mon.nivel === "liberado" ? "Situação" : mon.emEsperaJustificada ? "Em espera justificada" : "Sem atualização"}</span>
        <span className="cv-tempo" title="Tempo desde a última atualização operacional válida">
          {mon.nivel === "liberado" ? "✓ Liberado" : formatarDuracao(mon.minutosSemAtualizacao)}
        </span>
      </div>
      <dl className="cv-linhas">
        <div><dt>Tipo</dt><dd title={v.ocorrencia?.nome}>{v.ocorrencia?.nome || "—"}</dd></div>
        {c.falha_defeito && <div><dt>Defeito</dt><dd title={textoDefeito(c)}>{textoDefeito(c)}</dd></div>}
        <div><dt>Filial</dt><dd title={v.filial?.nome}>{v.filial?.nome || "—"}</dd></div>
        <div><dt>Abertura</dt><dd>{dataHoraCurta(c.aberto_em)} <span className="cv-total" title="Tempo total do chamado">· ⏱ {formatarDuracao(mon.minutosTotal)}</span></dd></div>
        <div><dt>KM</dt><dd>{km(c.km)}</dd></div>
        <div><dt>Atendente</dt><dd className="cv-atendente"><span className="bolinha" style={{ background: v.cor }} />{v.atendente?.nome ?? "Sem responsável"}</dd></div>
        <div><dt>Andamento</dt><dd title={nomeEtapa(c.etapa)}>{nomeEtapa(c.etapa)}</dd></div>
      </dl>
      {c.descricao && <p className="cv-descricao" title={c.descricao}>{c.descricao}</p>}
      <div className="cv-contato">
        <span title="Motorista">👤 {c.motorista_nome || "—"}</span>
        <span title="Telefone do motorista">☎ {c.motorista_telefone || "—"}</span>
      </div>
      <div className="cv-fases" role="group" aria-label="Status do chamado">
        {passos.map((x, i) => {
          const ehPag = x.id === "pagamento";
          // Pagamento só aparece feito quando há solicitação ativa (pendente, aprovada ou paga).
          const estado = ehPag && !pagAtivo ? "proxima" : i < atual ? "feita" : i === atual ? "atual" : "proxima";
          // Pagamento: abre a janela Faturado/PIX (de novo, se o financeiro recusou). Os outros: mudam a etapa.
          const clicavel = ehPag ? podePagar : podeMudar && i > atual;
          return (
            <button key={x.id} type="button" className={`cv-fase ${estado}${ehPag ? " cv-fase-pag" : ""}`} disabled={!clicavel} aria-pressed={i === atual}
              title={ehPag ? (pagAtivo ? `Pagamento #${pagto!.numero}: ${NOME_STATUS_PAGAMENTO[pagto!.status]}` : clicavel ? "Enviar para pagamento (Faturado ou PIX)" : "Pagamento") : i === atual ? `Status atual: ${x.nome}` : clicavel ? `Mudar para ${x.nome}` : x.nome}
              onClick={(e) => { e.stopPropagation(); if (!clicavel) return; if (ehPag) setPagando(true); else setMudarPara(FASES_CARD.findIndex((f) => f.id === x.id)); }}>
              {estado === "feita" ? "✓ " : ""}{x.curto}
            </button>
          );
        })}
      </div>
      <div className="cv-acoes">
        <button type="button" className="cv-btn-reporte" onClick={(e) => { e.stopPropagation(); setReportando(true); }}
          title="Escrever sobre o andamento deste carro" aria-label={`Report da placa ${c.placa}`}>
          ✎ Report{qtdReportes > 0 && <span className="cv-qtd">{qtdReportes}</span>}
        </button>
        {pagto && <span className={`cv-pagto st-${pagto.status}`} title={`Pagamento #${pagto.numero}`}>$ {NOME_STATUS_PAGAMENTO[pagto.status]}</span>}
        {c.demo && <span className="cv-demo" title="Dado fictício de demonstração">EXEMPLO</span>}
      </div>
    </div>
    {pagando && <ModalSolicitarPagamento c={c} aoFechar={() => setPagando(false)} />}
    {mudarPara != null && <ModalFase v={v} indice={mudarPara} aoFechar={() => setMudarPara(null)} />}
    {reportando && <ModalReporteRapido placa={c.placa} c={c} aoFechar={() => setReportando(false)} />}
    </>
  );
}

/** Confirmação da mudança de status pelo card. Vira um registro de etapa na linha do tempo, com o nome de quem clicou. */
function ModalFase({ v, indice, aoFechar }: { v: ChamadoVisao; indice: number; aoFechar: () => void }) {
  const { eu, registrar, avisar } = useSOS();
  const fase = FASES_CARD[indice];
  const [nota, setNota] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function confirmar() {
    setSalvando(true);
    try {
      await registrar(v.c, { tipo: "etapa", etapa: fase.etapa, descricao: `Status alterado no card para "${fase.nome}"${nota.trim() ? `: ${nota.trim()}` : ""}` });
      avisar("ok", `${formatarPlaca(v.c.placa)} agora está "${fase.nome}" (registrado por ${eu.nome}).`);
      aoFechar();
    } catch (e) {
      avisar("erro", (e as Error).message);
      setSalvando(false);
    }
  }
  return (
    <Modal largura={440} aoFechar={aoFechar} titulo={<>Mudar status · <span className="mono">{formatarPlaca(v.c.placa)}</span></>}
      rodape={<><button className="btn btn-sec" onClick={aoFechar}>Cancelar</button><button className="btn btn-pri" disabled={salvando} onClick={confirmar}>{salvando ? "Salvando…" : `Confirmar: ${fase.nome}`}</button></>}>
      <p>De <strong>{FASES_CARD[faseDoCard(v.c.etapa)]?.nome ?? "—"}</strong> para <strong>{fase.nome}</strong>. Fica na linha do tempo com seu nome ({eu.nome}), data e hora, e conta como atualização válida.</p>
      <textarea className="rr-texto" rows={3} placeholder="Observação (opcional)" aria-label="Observação da mudança" value={nota} onChange={(e) => setNota(e.target.value)} />
    </Modal>
  );
}
