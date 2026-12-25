import { useMemo, useState } from "react";
import { ListaAnexos } from "../components/Anexos";
import { ModalAtualizacao } from "../components/ModalAtualizacao";
import { ModalReporteRapido } from "../components/ModalReporteRapido";
import { Bolinha, Campo, Modal, PillAlerta, SeloDemo, Vazio } from "../components/ui";
import { textoDefeito } from "../domain/defeitos";
import { FiguraVeiculo } from "../components/VehicleIcon";
import { formatarDuracao } from "../domain/alertas";
import { podeAtribuir, podeAtualizarChamado, podeLancarCusto, podeVerChamado } from "../domain/permissoes";
import { formatarPlaca, nomeEtapa, NOME_SITUACAO, ordemEtapa } from "../domain/regras";
import { ETAPAS, NOME_CARGA, type Atualizacao, type Chamado } from "../domain/tipos";
import { useSOS } from "../data/store";
import { data, dataHora, km, moeda } from "../lib/formato";
import { minhaLocalizacao } from "../lib/geo";
import { montarVisao } from "../lib/visao";
import { NOME_FONTE } from "../components/PainelMapa";
import { PRIORIDADE } from "./Chamados";
import { BarraAtendimento } from "../components/BarraAtendimento";
import { ModalExcluirChamado, ModalPedirExclusao } from "../components/PedidoExclusao";
import { podeExcluir, podeSolicitarExclusao, somenteLeitura } from "../domain/permissoes";
import { irPara } from "../lib/rota";
import { mensagemDe, ModalMensagem, type ItemMensagem } from "../components/Mensagens";
import { ModalWhatsApp } from "../components/CardVeiculo";
import { kitSugerido, MARCA_ANTES, MARCA_DEPOIS, MARCA_MOTORISTA, prazosDe, textoDoChamado } from "../domain/campo";

const NOME_TIPO: Record<Atualizacao["tipo"], string> = {
  etapa: "Etapa", operacional: "Andamento", justificativa: "Justificativa de espera", observacao: "Observação administrativa", atribuicao: "Responsável", correcao: "Correção",
};

export function ChamadoDetalhe({ id }: { id: string }) {
  const { dados, eu, agora, registrarPosicao, registrar, avisar } = useSOS();
  const c = dados.chamados.find((x) => x.id === id);
  const [msg, setMsg] = useState<ItemMensagem | null>(null);
  const [modal, setModal] = useState<null | "atualizar" | "custo" | "report" | "whats" | "pedir" | "excluir" | { corrige: Atualizacao }>(null);
  const v = useMemo(() => (c ? montarVisao([c], dados, agora)[0] : null), [c, dados, agora]);
  if (!c || !v || !podeVerChamado(eu, c)) return <Vazio>Chamado não encontrado ou fora do seu acesso. <a href="#/chamados">Voltar</a></Vazio>;

  const linha = dados.atualizacoes.filter((a) => a.chamado_id === c.id).sort((a, b) => a.criado_em.localeCompare(b.criado_em));
  const correcoes = new Map<string, Atualizacao[]>();
  linha.filter((a) => a.corrige_id).forEach((a) => correcoes.set(a.corrige_id!, [...(correcoes.get(a.corrige_id!) ?? []), a]));
  const anexos = dados.anexos.filter((a) => a.chamado_id === c.id);
  const custos = dados.custos.filter((x) => x.chamado_id === c.id);
  const totalCustos = custos.reduce((s, x) => s + x.valor, 0);
  const reportes = dados.reportes.filter((r) => r.placa === c.placa).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  const outros = dados.chamados.filter((x) => x.placa === c.placa && x.id !== c.id);
  const podeOperar = podeAtualizarChamado(eu, c);
  const podeAssumir = !c.atendente_id && podeAtribuir(eu, c, eu.id) && eu.atendente;
  const alcancadas = new Set(linha.filter((a) => a.etapa).map((a) => a.etapa));
  if (c.atendente_id) alcancadas.add("responsavel_atribuido");

  async function compartilharLocal() {
    try { const g = await minhaLocalizacao(); await registrarPosicao(c as Chamado, g.lat, g.lng, "celular"); avisar("ok", "Localização enviada para o mapa."); }
    catch (e) { avisar("erro", (e as Error).message); }
  }

  return (
    <div className="pagina detalhe" style={{ "--cor-atendente": v.cor } as React.CSSProperties}>
      <a href="#/chamados" className="voltar" onClick={(e) => { if (history.length > 1) { e.preventDefault(); history.back(); } }}>← Voltar</a>
      <header className="detalhe-topo">
        <div className="dt-id">
          <FiguraVeiculo desenho={v.tipoVeiculo?.desenho} largura={110} titulo={v.tipoVeiculo?.nome} />
          <div>
            <h1><span className="cv-placa">{formatarPlaca(c.placa)}</span> <small>OS #{c.numero}</small> {c.demo && <SeloDemo texto="Chamado fictício" />}</h1>
            <p className="sub">{v.ocorrencia?.nome} · {v.filial?.nome} · aberto em {dataHora(c.aberto_em)}</p>
          </div>
        </div>
        <div className="dt-status">
          <PillAlerta nivel={v.mon.nivel} minutos={v.mon.minutosSemAtualizacao} espera={v.mon.emEsperaJustificada} />
          <span className="etiqueta">{NOME_SITUACAO[v.situacao]}</span>
          <span className="etiqueta resp"><Bolinha cor={v.cor} /> {v.atendente?.nome ?? "Sem responsável"}</span>
        </div>
        <div className="dt-acoes">
          {podeAssumir && <button className="btn btn-sec" onClick={async () => { try { await registrar(c, { tipo: "atribuicao", atendente_id: eu.id, descricao: "" }); avisar("ok", "Você assumiu o chamado."); } catch (e) { avisar("erro", (e as Error).message); } }}>Assumir chamado</button>}
          {podeOperar && c.etapa !== "encerrado" && c.etapa !== "cancelado" && <button className="btn btn-sec" onClick={compartilharLocal}>⌖ Enviar minha localização</button>}
          <button className="btn btn-sec" onClick={() => setModal("whats")}>📋 Status para WhatsApp</button>
          {podeSolicitarExclusao(eu) && <button className="btn btn-perigo-sec" onClick={() => setModal("pedir")}>Solicitar exclusão</button>}
          {podeExcluir(eu) && <button className="btn btn-perigo-sec" onClick={() => setModal("excluir")}>Excluir O.S.</button>}
          {!somenteLeitura(eu) && <button className="btn btn-pri" onClick={() => setModal("atualizar")}>+ ADICIONAR ATUALIZAÇÃO</button>}
        </div>
      </header>

      <section className="tempos" aria-label="Tempos">
        <div><span>Tempo total do chamado</span><strong>{formatarDuracao(v.mon.minutosTotal)}</strong></div>
        <div className={`nivel-${v.mon.nivel}`}><span>Sem atualização operacional válida</span>
          <strong>{v.mon.nivel === "liberado" ? "—" : v.mon.emEsperaJustificada ? "suspenso" : formatarDuracao(v.mon.minutosSemAtualizacao)}</strong></div>
        <div><span>Última atualização válida</span><strong>{dataHora(c.ultima_valida_em)}</strong></div>
        {c.espera_ate && <div><span>Espera justificada até</span><strong>{dataHora(c.espera_ate)}</strong><small>{c.espera_motivo}</small></div>}
      </section>

      <BarraAtendimento m={v.marcos} prazos={prazosDe(dados.config)} />
      {v.pedido && <p className="nota-alerta">⏸ {/^aguardando\b/i.test(v.pedido.texto) ? v.pedido.texto.replace(/\.$/, "") : `Aguardando ${v.pedido.texto}`} (desde {dataHora(v.pedido.desde)}, {v.pedido.quem}). O prazo do reparo está pausado.</p>}
      <details className="etapas-detalhe"><summary>Ver as 10 etapas detalhadas</summary>
      <ol className="etapas" aria-label="Etapas do atendimento">
        {ETAPAS.map((e) => (
          <li key={e.id} className={`${alcancadas.has(e.id) ? "feita" : ""}${c.etapa === e.id ? " atual" : ""}${e.id === "aguardando" && !alcancadas.has(e.id) && ordemEtapa(c.etapa) > ordemEtapa("aguardando") ? " pulada" : ""}`}>
            <span className="etapa-bola">{ordemEtapa(e.id) + 1}</span><span className="etapa-nome">{e.nome}</span>
          </li>
        ))}
      </ol>
      </details>
      {c.etapa === "cancelado" && <p className="nota-alerta">Chamado cancelado.</p>}

      <div className="detalhe-grade">
        <section className="bloco">
          <h2>Linha do tempo</h2>
          <ol className="linha-tempo">
            {[...linha].reverse().map((a) => (
              <li key={a.id} className={`lt-item tipo-${a.tipo}${correcoes.has(a.id) ? " corrigido" : ""}`}>
                <div className="lt-marca" />
                <div className="lt-corpo">
                  <div className="lt-cab">
                    <strong>{a.tipo === "etapa" ? nomeEtapa(a.etapa) : NOME_TIPO[a.tipo]}</strong>
                    <span className={`selo-valida ${a.valida ? "sim" : "nao"}`} title={a.valida ? "Zerou o relógio de inatividade" : "Não altera o relógio de inatividade"}>{a.valida ? "↻ válida" : "não zera"}</span>
                    <time>{dataHora(a.criado_em)}</time>
                  </div>
                  <p>{a.descricao}</p>
                  {a.espera_ate && <small>Espera até {dataHora(a.espera_ate)}</small>}
                  {a.corrige_id && <small className="lt-ref">Corrige o registro de {dataHora(linha.find((x) => x.id === a.corrige_id)?.criado_em)}</small>}
                  {correcoes.has(a.id) && <small className="lt-ref">⚠ Este registro foi corrigido depois (ver correção acima).</small>}
                  <div className="lt-rodape">
                    <span>{a.usuario_nome}</span>
                    {a.lat != null && <span>⌖ {a.lat.toFixed(4)}, {a.lng?.toFixed(4)}</span>}
                    {!somenteLeitura(eu) && a.tipo !== "correcao" && a.etapa !== "aberto" && <button className="btn-link" onClick={() => setModal({ corrige: a })}>Corrigir</button>}
                    {(() => { const m = mensagemDe(a, c, dados); return m && <button className="btn-link" onClick={() => setMsg({ a, c, m })} aria-label={`Mensagem: ${m.titulo}`}>📋 Mensagem</button>; })()}
                  </div>
                  <ListaAnexos anexos={dados.anexos.filter((x) => x.atualizacao_id === a.id)} />
                </div>
              </li>
            ))}
          </ol>
          <p className="nota-info">Registros não podem ser apagados. Para corrigir, use "Corrigir": o original permanece e a correção fica na auditoria.</p>
        </section>

        <div className="coluna-lateral">
          {v.rec && (
            <section className={`bloco recorrencia rec-${v.rec.nivel}`} aria-label="Recorrência do veículo">
              <h2>🔁 Recorrência {v.rec.nivel === "alta" ? "alta" : "média"} <small>análise automática</small></h2>
              <ul>{v.rec.motivos.map((m) => <li key={m}>{m.replace(/^./, (x) => x.toUpperCase())}</li>)}</ul>
              <p className="rec-recomendacao"><strong>O que fazer:</strong> {v.rec.recomendacao}</p>
              <ol className="rec-hist">{v.rec.chamados.filter((x) => x.id !== c.id).slice(0, 5).map((x) => (
                <li key={x.id}><a href={`#/chamados/${x.id}`}>OS #{x.numero}</a> · {data(x.aberto_em)} · {x.falha_defeito || dados.tipos_ocorrencia.find((t) => t.id === x.tipo_ocorrencia_id)?.nome || x.descricao}</li>
              ))}</ol>
            </section>
          )}
          <Evidencias linha={linha} anexos={anexos} />
          <section className="bloco kit">
            <h2>Kit para levar na viatura</h2>
            {(() => { const k = kitSugerido(textoDoChamado(c, v.ocorrencia?.nome)); return (<>
              <small className="sub">{k.kits.length ? `Sugerido pelo sintoma: ${k.kits.join(", ")}` : "Sintoma sem kit específico: itens básicos"}</small>
              <ul className="kit-lista">{k.itens.map((i) => <li key={i}>☐ {i}</li>)}</ul></>); })()}
          </section>
          <section className="bloco">
            <h2>Dados do chamado</h2>
            <dl className="dados-lista">
              <dt>Placa</dt><dd className="mono">{formatarPlaca(c.placa)}</dd>
              <dt>Tipo de veículo</dt><dd>{v.tipoVeiculo?.nome ?? "—"}</dd>
              <dt>Modelo</dt><dd>{[c.modelo, c.marca].filter(Boolean).join(" | ") || "—"}</dd>
              <dt>Quilometragem</dt><dd>{km(c.km)}</dd>
              {c.falha_defeito && <><dt>Defeito</dt><dd>{textoDefeito(c)}{c.cod_defeito && <> · código <strong>{c.cod_defeito}</strong></>}{c.origem_os && <> · origem {c.origem_os}</>}</dd></>}
              <dt>Carga</dt><dd>{c.carga ? <span className={`tag-carga ${c.carga}`}>{NOME_CARGA[c.carga]}</span> : "—"}</dd>
              <dt>Filial</dt><dd>{v.filial?.nome ?? "—"}</dd>
              <dt>Motorista</dt><dd>{c.motorista_nome || "—"} {c.motorista_telefone && <a href={`tel:${c.motorista_telefone.replace(/\D/g, "")}`}>{c.motorista_telefone}</a>}</dd>
              <dt>Ocorrência</dt><dd>{v.ocorrencia?.nome ?? "—"}</dd>
              <dt>Prioridade</dt><dd><span className={`prio prio-${c.prioridade}`}>{PRIORIDADE[c.prioridade]}</span></dd>
              <dt>Problema</dt><dd>{c.descricao}</dd>
              <dt>Local</dt><dd>{c.local_descricao || "—"}</dd>
              <dt>Posição</dt><dd>{v.posicao ? <>{v.posicao.lat.toFixed(4)}, {v.posicao.lng.toFixed(4)} <small className={v.posicao.fonte === "demo" ? "texto-demo" : ""}>({NOME_FONTE[v.posicao.fonte]}, {dataHora(v.posicao.quando)})</small></> : "—"}</dd>
              <dt>Aberto por</dt><dd>{dados.usuarios.find((u) => u.id === c.aberto_por)?.nome ?? "—"}</dd>
              {c.liberado_em && <><dt>Liberado em</dt><dd>{dataHora(c.liberado_em)}</dd></>}
              {c.encerrado_em && <><dt>Encerrado em</dt><dd>{dataHora(c.encerrado_em)}</dd></>}
            </dl>
          </section>

          <section className="bloco">
            <div className="secao-topo"><h2>Custos</h2>{podeLancarCusto(eu, c) && <button className="btn btn-sec" onClick={() => setModal("custo")}>+ Lançar custo</button>}</div>
            {custos.length ? (
              <table className="tabela compacta"><tbody>
                {custos.map((x) => <tr key={x.id}><td>{dados.categorias_despesa.find((k) => k.id === x.categoria_id)?.nome}</td><td>{x.descricao}<br /><small>{x.fornecedor} · {data(x.data)}</small></td><td className="num">{moeda(x.valor)}</td></tr>)}
                <tr className="total"><td colSpan={2}>Total</td><td className="num">{moeda(totalCustos)}</td></tr>
              </tbody></table>
            ) : <p className="sub">Nenhum custo lançado.</p>}
          </section>

          <section className="bloco">
            <h2>Fotos e documentos ({anexos.length})</h2>
            {anexos.length ? <ListaAnexos anexos={anexos} /> : <p className="sub">Nenhum anexo. Adicione pela atualização.</p>}
          </section>

          <section className="bloco">
            <div className="secao-topo"><h2>Histórico da placa</h2>{!somenteLeitura(eu) && <button className="cv-btn-reporte" onClick={() => setModal("report")}>✎ Report</button>}</div>
            {outros.length + reportes.length === 0 ? <p className="sub">Sem outras ocorrências.</p> : (
              <ul className="historico">
                {outros.map((o) => <li key={o.id}><a href={`#/chamados/${o.id}`}>Chamado #{o.numero}</a> · {data(o.aberto_em)} · {nomeEtapa(o.etapa)}</li>)}
                {reportes.map((r) => <li key={r.id}><strong>{r.usuario_nome}</strong> · {dataHora(r.criado_em)}<br />{r.descricao}</li>)}
              </ul>
            )}
          </section>
        </div>
      </div>

      {modal === "atualizar" && <ModalAtualizacao chamado={c} aoFechar={() => setModal(null)} />}
      {modal && typeof modal === "object" && <ModalAtualizacao chamado={c} corrige={modal.corrige} aoFechar={() => setModal(null)} />}
      {modal === "report" && <ModalReporteRapido placa={c.placa} c={c} aoFechar={() => setModal(null)} />}
      {msg && <ModalMensagem item={msg} aoFechar={() => setMsg(null)} />}
      {modal === "pedir" && <ModalPedirExclusao alvo={{ tipo: "chamado", id: c.id, nome: `O.S. #${c.numero} · ${formatarPlaca(c.placa)}` }} aoFechar={() => setModal(null)} />}
      {modal === "excluir" && <ModalExcluirChamado chamado={c} aoFechar={() => setModal(null)} aoExcluir={() => irPara("chamados")} />}
      {modal === "whats" && <ModalWhatsApp v={v} aoFechar={() => setModal(null)} />}
      {modal === "custo" && <ModalCusto chamado={c} aoFechar={() => setModal(null)} />}
    </div>
  );
}

function ModalCusto({ chamado, aoFechar }: { chamado: Chamado; aoFechar: () => void }) {
  const { dados, lancarCusto, avisar } = useSOS();
  const [f, setF] = useState({ categoria_id: dados.categorias_despesa[0]?.id ?? "", descricao: "", fornecedor: "", valor: "", data: new Date().toISOString().slice(0, 10) });
  const [erro, setErro] = useState("");
  async function salvar() {
    const valor = Number(f.valor.replace(/\./g, "").replace(",", "."));
    if (!f.categoria_id) return setErro("Escolha a categoria.");
    if (!Number.isFinite(valor) || valor <= 0) return setErro("Informe um valor maior que zero.");
    try { await lancarCusto(chamado, { categoria_id: f.categoria_id, descricao: f.descricao.trim(), fornecedor: f.fornecedor.trim(), valor, data: f.data }); avisar("ok", "Custo lançado."); aoFechar(); }
    catch (e) { setErro((e as Error).message); }
  }
  return (
    <Modal titulo={`Lançar custo · #${chamado.numero}`} aoFechar={aoFechar} largura={520}
      rodape={<><button className="btn btn-sec" onClick={aoFechar}>Cancelar</button><button className="btn btn-pri" onClick={salvar}>Salvar</button></>}>
      <div className="form-grade compacta">
        <Campo rotulo="Categoria"><select value={f.categoria_id} onChange={(e) => setF({ ...f, categoria_id: e.target.value })}>
          {dados.categorias_despesa.map((k) => <option key={k.id} value={k.id}>{k.nome}</option>)}</select></Campo>
        <Campo rotulo="Valor (R$)"><input inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} placeholder="0,00" /></Campo>
        <Campo rotulo="Descrição" largo><input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Campo>
        <Campo rotulo="Fornecedor"><input value={f.fornecedor} onChange={(e) => setF({ ...f, fornecedor: e.target.value })} /></Campo>
        <Campo rotulo="Data"><input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></Campo>
      </div>
      {erro && <p className="erro-texto" role="alert">{erro}</p>}
    </Modal>
  );
}

/** Evidências de campo: fotos do antes e do depois e a confirmação do motorista. */
function Evidencias({ linha, anexos }: { linha: Atualizacao[]; anexos: import("../domain/tipos").Anexo[] }) {
  const antes = linha.filter((a) => a.descricao.includes(MARCA_ANTES)).map((a) => a.id);
  const depois = linha.filter((a) => a.descricao.includes(MARCA_DEPOIS) || a.descricao.includes(MARCA_MOTORISTA)).map((a) => a.id);
  const conf = linha.find((a) => a.descricao.includes(MARCA_MOTORISTA));
  const fotosAntes = anexos.filter((x) => x.atualizacao_id && antes.includes(x.atualizacao_id));
  const fotosDepois = anexos.filter((x) => x.atualizacao_id && depois.includes(x.atualizacao_id) && !/assinatura-motorista/.test(x.nome));
  const assinatura = anexos.filter((x) => /assinatura-motorista/.test(x.nome));
  const confTxt = conf?.descricao.match(new RegExp(`${MARCA_MOTORISTA}: ([^·]+)`))?.[1]?.trim();
  return (
    <section className="bloco evidencias">
      <h2>Evidências de campo</h2>
      <h3>Antes</h3>{fotosAntes.length ? <ListaAnexos anexos={fotosAntes} /> : <p className="sub">Sem fotos do antes.</p>}
      <h3>Depois</h3>{fotosDepois.length ? <ListaAnexos anexos={fotosDepois} /> : <p className="sub">Sem fotos do depois.</p>}
      <h3>Motorista</h3>
      {conf ? <><p className="ev-ok">✓ {confTxt}{conf.descricao.includes("por telefone") ? " · confirmou por telefone" : ""}</p>{assinatura.length > 0 && <ListaAnexos anexos={assinatura} />}</> : <p className="sub">Confirmação pedida ao liberar.</p>}
    </section>
  );
}
