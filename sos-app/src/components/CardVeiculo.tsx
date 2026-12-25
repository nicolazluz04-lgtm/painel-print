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
import { podeAtualizarChamado, somenteLeitura } from "../domain/permissoes";
import { Modal } from "./ui";
import { useState } from "react";
import { useSOS } from "../data/store";
import { ModalReporteRapido } from "./ModalReporteRapido";
import { CamposPagamento } from "./CamposPagamento";
import { erroFormaPagamento, FORMA_VAZIA, textoFormaPagamento } from "../domain/liberacao";
import { cronometroAtual, MARCA_ANTES, MARCA_ASSINATURA, MARCA_DEPOIS, MARCA_MOTORISTA, MARCA_PECA, MARCA_RETOMADA, mensagemWhatsApp, prazosDe } from "../domain/campo";
import { SeletorArquivos } from "./ui";
import { Assinatura } from "./Assinatura";
import { paraInputDataHora } from "../lib/formato";

export function CardVeiculo({ v, aoAbrir }: { v: ChamadoVisao; aoAbrir: (id: string) => void }) {
  const { c, mon } = v;
  const parado = mon.nivel === "alerta" || mon.nivel === "critico";
  const { dados, eu, recentes } = useSOS();
  const [reportando, setReportando] = useState(false);
  const [mudarPara, setMudarPara] = useState<number | null>(null);
  const [janela, setJanela] = useState<"" | "whats" | "peca">("");
  // Passos do card: Aberto → Despachada → No local → Em reparo → Liberado (com o horário de cada um)
  const atual = faseDoCard(c.etapa);
  const prazos = prazosDe(dados.config);
  const crono = cronometroAtual(v.marcos, prazos);
  const hora = (t: number | null) => (t == null ? "" : new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));
  const podeMudar = podeAtualizarChamado(eu, c) && c.etapa !== "encerrado" && c.etapa !== "cancelado";
  const qtdReportes = dados.reportes.filter((r) => r.placa === c.placa).length;
  return (
    <>
    <div role="button" tabIndex={0} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); aoAbrir(c.id); } }} className={`card-veiculo nivel-${mon.nivel}${parado ? " parado" : ""}${c.carga === "carregado" ? " carregado" : ""}${recentes[c.id] ? " recem" : ""}`} style={{ "--cor-atendente": v.cor } as React.CSSProperties}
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
      {crono && (
        <div className={`cv-sla sla-${crono.pausado ? "pausa" : crono.cor}`} title={`Prazo da etapa ${crono.trecho}: ${crono.prazo} min (Configurações)`}>
          <span className="cv-rot">{crono.pausado ? "⏸ Prazo pausado" : `Prazo · ${crono.trecho}`}</span>
          <span className="cv-sla-tempo">{formatarDuracao(Math.round(crono.min))} <small>/ {formatarDuracao(crono.prazo)}</small></span>
        </div>
      )}
      {v.rec && <div className={`cv-rec rec-${v.rec.nivel}`} title={`${v.rec.resumo}. ${v.rec.recomendacao}`} data-recorrencia={v.rec.nivel}>🔁 {v.rec.retornoDias != null ? "Retrabalho? " : "Recorrente · "}{v.rec.motivos[0]}</div>}
      {v.pedido && <div className="cv-peca" title={`Desde ${dataHoraCurta(v.pedido.desde)} · ${v.pedido.quem}`}>⏸ {MARCA_PECA}: {v.pedido.texto}</div>}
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
        {FASES_CARD.map((x, i) => {
          const estado = i < atual ? "feita" : i === atual ? "atual" : "proxima";
          const clicavel = podeMudar && i > atual;
          return (
            <button key={x.id} type="button" className={`cv-fase ${estado}`} disabled={!clicavel} aria-pressed={i === atual}
              title={i === atual ? `Status atual: ${x.nome}` : clicavel ? `Mudar para ${x.nome}` : x.nome}
              onClick={(e) => { e.stopPropagation(); if (clicavel) setMudarPara(i); }}>
              <span>{estado === "feita" ? "✓ " : ""}{x.curto}</span>{v.marcos.em[i] != null && i <= atual && <small className="cv-fase-hora">{hora(v.marcos.em[i])}</small>}
            </button>
          );
        })}
      </div>
      <div className="cv-acoes">
        {!somenteLeitura(eu) && <button type="button" className="cv-btn-reporte" onClick={(e) => { e.stopPropagation(); setReportando(true); }}
          title="Escrever sobre o andamento deste carro" aria-label={`Report da placa ${c.placa}`}>
          ✎ Report{qtdReportes > 0 && <span className="cv-qtd">{qtdReportes}</span>}
        </button>}
        <button type="button" className="cv-btn-acao cv-btn-whats" onClick={(e) => { e.stopPropagation(); setJanela("whats"); }} title="Mensagem pronta com o status para o WhatsApp">📋 WhatsApp</button>
        {podeMudar && atual >= 1 && atual <= 3 && (c.etapa === "aguardando"
          ? <button type="button" className="cv-btn-acao cv-btn-peca retomar" onClick={(e) => { e.stopPropagation(); setJanela("peca"); }} title="A peça ou o terceiro chegou: retomar o reparo">▶ Peça chegou</button>
          : <button type="button" className="cv-btn-acao cv-btn-peca" onClick={(e) => { e.stopPropagation(); setJanela("peca"); }} title="Pausa o prazo do reparo e avisa compras/almoxarifado">⏸ Peça</button>)}
        {c.demo && <span className="cv-demo" title="Dado fictício de demonstração">EXEMPLO</span>}
      </div>
    </div>
    {mudarPara != null && <ModalFase v={v} indice={mudarPara} aoFechar={() => setMudarPara(null)} />}
    {janela === "whats" && <ModalWhatsApp v={v} aoFechar={() => setJanela("")} />}
    {janela === "peca" && <ModalPeca v={v} aoFechar={() => setJanela("")} />}
    {reportando && <ModalReporteRapido placa={c.placa} c={c} aoFechar={() => setReportando(false)} />}
    </>
  );
}

/** Confirmação da mudança de status pelo card. Vira um registro de etapa na linha do tempo, com o nome de quem clicou.
 *  Em reparo: aceita as fotos do ANTES.
 *  Liberado: exige a forma de pagamento e a confirmação do motorista (assinatura ou confirmação por telefone); aceita as fotos do DEPOIS. */
function ModalFase({ v, indice, aoFechar }: { v: ChamadoVisao; indice: number; aoFechar: () => void }) {
  const { eu, registrar, avisar } = useSOS();
  const fase = FASES_CARD[indice];
  const [nota, setNota] = useState("");
  const [salvando, setSalvando] = useState(false);
  const liberar = fase.id === "liberado";
  const reparo = fase.id === "reparo";
  const [fotos, setFotos] = useState<File[]>([]);
  const [pag, setPag] = useState(FORMA_VAZIA);
  const [motorista, setMotorista] = useState(v.c.motorista_nome || "");
  const [assinatura, setAssinatura] = useState<File | null>(null);
  const [porTelefone, setPorTelefone] = useState(false);
  const [erro, setErro] = useState("");
  async function confirmar() {
    let falta = liberar ? erroFormaPagamento(pag) : null;
    if (!falta && liberar && !motorista.trim()) falta = "Informe o nome do motorista que recebeu o veículo.";
    if (!falta && liberar && !assinatura && !porTelefone) falta = "Peça a assinatura do motorista ou marque que ele confirmou por telefone.";
    if (falta) { setErro(falta); return; }
    setSalvando(true);
    try {
      const partes = [`Status alterado no card para "${fase.nome}"`];
      if (reparo && fotos.length) partes.push(`${MARCA_ANTES} (${fotos.length})`);
      if (liberar) {
        partes.push(textoFormaPagamento(pag));
        partes.push(`${MARCA_MOTORISTA}: ${motorista.trim()}${assinatura ? ` (${MARCA_ASSINATURA})` : " (por telefone)"}`);
        if (fotos.length) partes.push(`${MARCA_DEPOIS} (${fotos.length})`);
      }
      const arquivos = [...fotos, ...(liberar && assinatura ? [assinatura] : [])];
      await registrar(v.c, { tipo: "etapa", etapa: fase.etapa, descricao: partes.join(" · ") + (nota.trim() ? `: ${nota.trim()}` : "") }, arquivos);
      avisar("ok", `${formatarPlaca(v.c.placa)} agora está "${fase.nome}" (registrado por ${eu.nome}).`);
      aoFechar();
    } catch (e) {
      avisar("erro", (e as Error).message);
      setSalvando(false);
    }
  }
  const limpar = () => setErro("");
  return (
    <Modal largura={liberar || reparo ? 600 : 440} aoFechar={aoFechar} titulo={<>Mudar status · <span className="mono">{formatarPlaca(v.c.placa)}</span></>}
      rodape={<><button className="btn btn-sec" onClick={aoFechar}>Cancelar</button><button className="btn btn-pri btn-grande" disabled={salvando} onClick={confirmar}>{salvando ? "Salvando…" : `Confirmar: ${fase.nome}`}</button></>}>
      <p>De <strong>{FASES_CARD[faseDoCard(v.c.etapa)]?.nome ?? "—"}</strong> para <strong>{fase.nome}</strong>. Fica na linha do tempo com seu nome ({eu.nome}), data e hora, e conta como atualização válida.</p>
      {liberar && <CamposPagamento f={pag} mudar={(p) => { limpar(); setPag((a) => ({ ...a, ...p })); }} />}
      {liberar && (
        <fieldset className="lib-pag">
          <legend>Confirmação do motorista *</legend>
          <label className="campo"><span className="campo-rotulo">Nome do motorista</span><input aria-label="Nome do motorista" value={motorista} onChange={(e) => { limpar(); setMotorista(e.target.value); }} /></label>
          {!porTelefone && <Assinatura aoMudar={(f) => { limpar(); setAssinatura(f); }} />}
          <label className="check"><input type="checkbox" checked={porTelefone} onChange={(e) => { limpar(); setPorTelefone(e.target.checked); }} /> Motorista não está no local: confirmou por telefone</label>
        </fieldset>
      )}
      {(reparo || liberar) && <SeletorArquivos arquivos={fotos} aoMudar={setFotos} rotulo={reparo ? "📷 Fotos do ANTES (peça/problema)" : "📷 Fotos do DEPOIS (serviço feito)"} />}
      <textarea className="rr-texto" rows={2} placeholder="Observação (opcional)" aria-label="Observação da mudança" value={nota} onChange={(e) => setNota(e.target.value)} />
      {erro && <p className="erro-texto" role="alert">{erro}</p>}
    </Modal>
  );
}

/** Mensagem pronta com o status (placa, local, responsável, previsão e etapa) para colar no WhatsApp. Não envia nada sozinho. */
export function ModalWhatsApp({ v, aoFechar }: { v: ChamadoVisao; aoFechar: () => void }) {
  const { dados, agora, avisar } = useSOS();
  const texto = mensagemWhatsApp({ c: v.c, filial: v.filial?.nome, ocorrencia: v.ocorrencia?.nome, atendente: v.atendente?.nome, marcos: v.marcos,
    prazos: prazosDe(dados.config), pedido: v.pedido?.texto, agora: agora.getTime() });
  const fone = (v.c.motorista_telefone || "").replace(/\D/g, "");
  const link = `https://wa.me/${fone.length >= 10 ? (fone.startsWith("55") ? fone : `55${fone}`) : ""}?text=${encodeURIComponent(texto)}`;
  async function copiar() {
    try { await navigator.clipboard.writeText(texto); } catch {
      const t = document.createElement("textarea"); t.value = texto; document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove();
    }
    avisar("ok", "Mensagem copiada: cole no WhatsApp do motorista ou do tráfego.");
    aoFechar();
  }
  return (
    <Modal largura={480} aoFechar={aoFechar} titulo={<>Status para o WhatsApp · <span className="mono">{formatarPlaca(v.c.placa)}</span></>}
      rodape={<><a className="btn btn-sec" href={link} target="_blank" rel="noreferrer">Abrir no WhatsApp</a><button className="btn btn-pri btn-grande" onClick={copiar}>📋 Copiar mensagem</button></>}>
      <pre className="whats-previa" aria-label="Mensagem pronta">{texto}</pre>
      <p className="sub">Nada é enviado sozinho: você copia ou abre o WhatsApp e escolhe para quem mandar.</p>
    </Modal>
  );
}

/** Aguardando peça/terceiro: pausa o prazo do reparo, justifica a espera (não fica crítico) e avisa compras/almoxarifado. */
function ModalPeca({ v, aoFechar }: { v: ChamadoVisao; aoFechar: () => void }) {
  const { dados, registrar, avisar } = useSOS();
  const retomar = v.c.etapa === "aguardando";
  const [tipo, setTipo] = useState<"Peça" | "Terceiro">("Peça");
  const [texto, setTexto] = useState("");
  const maxMin = dados.config.justificativa_max_min;
  const [previsao, setPrevisao] = useState(() => paraInputDataHora(new Date(Date.now() + Math.min(120, maxMin) * 60_000)));
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    if (!retomar && !texto.trim()) { setErro("Diga o que está faltando (ex.: válvula relé do freio, guincho pesado)."); return; }
    setSalvando(true);
    try {
      if (retomar) {
        await registrar(v.c, { tipo: "etapa", etapa: "execucao", descricao: `${MARCA_RETOMADA}: reparo retomado${texto.trim() ? ` · ${texto.trim()}` : ""}` });
        avisar("ok", `${formatarPlaca(v.c.placa)}: reparo retomado, prazo voltou a correr.`);
      } else {
        const ate = new Date(previsao);
        const hh = ate.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
        await registrar(v.c, { tipo: "etapa", etapa: "aguardando", descricao: `${MARCA_PECA}: ${tipo} — ${texto.trim()} · previsão ${hh} (compras/almoxarifado avisados)` });
        if (ate.getTime() > Date.now()) await registrar({ ...v.c, etapa: "aguardando" }, { tipo: "justificativa", descricao: `${tipo} a caminho: ${texto.trim()}`, espera_ate: ate.toISOString() }).catch(() => {});
        avisar("ok", `${formatarPlaca(v.c.placa)}: aguardando ${tipo.toLowerCase()}. Prazo do reparo pausado e compras/almoxarifado avisados no Atendimento.`);
      }
      aoFechar();
    } catch (e) { setErro((e as Error).message); setSalvando(false); }
  }
  return (
    <Modal largura={480} aoFechar={aoFechar} titulo={<>{retomar ? "Peça/terceiro chegou" : "Aguardando peça ou terceiro"} · <span className="mono">{formatarPlaca(v.c.placa)}</span></>}
      rodape={<><button className="btn btn-sec" onClick={aoFechar}>Cancelar</button><button className="btn btn-pri btn-grande" disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : retomar ? "▶ Retomar o reparo" : "⏸ Pausar e avisar compras"}</button></>}>
      {retomar ? <p>Faltava: <strong>{v.pedido?.texto ?? "—"}</strong>. O prazo do reparo volta a correr a partir de agora.</p> : (
        <>
          <div className="lib-modos" role="radiogroup" aria-label="O que está faltando">
            {(["Peça", "Terceiro"] as const).map((t) => (
              <button key={t} type="button" role="radio" aria-checked={tipo === t} className={tipo === t ? "ativo" : ""} onClick={() => setTipo(t)}>
                <strong>{t}</strong><small>{t === "Peça" ? "compras/almoxarifado" : "guincho, borracheiro, autorizada"}</small>
              </button>
            ))}
          </div>
          <label className="campo"><span className="campo-rotulo">O que falta *</span><input aria-label="O que falta" value={texto} onChange={(e) => { setErro(""); setTexto(e.target.value); }} placeholder="Ex.: válvula relé do freio" /></label>
          <label className="campo"><span className="campo-rotulo">Previsão de chegada</span><input type="datetime-local" aria-label="Previsão de chegada" value={previsao} onChange={(e) => setPrevisao(e.target.value)} />
            <small className="campo-dica">Até {maxMin} min o chamado não fica crítico por falta de atualização.</small></label>
        </>
      )}
      {retomar && <textarea className="rr-texto" rows={2} placeholder="Observação (opcional)" aria-label="Observação" value={texto} onChange={(e) => setTexto(e.target.value)} />}
      {erro && <p className="erro-texto" role="alert">{erro}</p>}
    </Modal>
  );
}
