// Aba Financeiro: solicitações de pagamento ao prestador. O supervisor e o analista financeiro veem todas
// e decidem (aprovar, marcar como pago, recusar); a equipe acompanha as dos seus chamados.
import { useMemo, useState } from "react";
import { ListaAnexos } from "../components/Anexos";
import { ModalDecisao } from "../components/Pagamentos";
import { Vazio } from "../components/ui";
import { FiguraVeiculo } from "../components/VehicleIcon";
import { desenhoDoModelo } from "../domain/tipologia";
import { DOCUMENTOS_PAGAMENTO, NOME_PIX, NOME_STATUS_PAGAMENTO, type AcaoPagamento } from "../domain/financeiro";
import { podeDecidirPagamento, podeVerPagamento } from "../domain/permissoes";
import { formatarPlaca, nomeEtapa } from "../domain/regras";
import type { Pagamento, StatusPagamento } from "../domain/tipos";
import { useSOS } from "../data/store";
import { data, dataHora, km, moeda } from "../lib/formato";

const ABAS: { id: StatusPagamento | ""; nome: string }[] = [
  { id: "pendente", nome: "Pendentes" }, { id: "pago", nome: "Pagos" }, { id: "recusado", nome: "Recusados" }, { id: "", nome: "Todos" },
];
// "aprovado" (fluxo antigo) conta como pendente: ainda falta confirmar com comprovante e nota fiscal
const naAba = (st: StatusPagamento, aba: StatusPagamento | "") => !aba || st === aba || (aba === "pendente" && st === "aprovado");

export function Financeiro() {
  const { dados, eu, avisar } = useSOS();
  const [aba, setAba] = useState<StatusPagamento | "">("pendente");
  const [busca, setBusca] = useState("");
  const [decisao, setDecisao] = useState<{ p: Pagamento; acao: AcaoPagamento } | null>(null);
  const decide = podeDecidirPagamento(eu);

  const visiveis = useMemo(() => dados.pagamentos.filter((p) => podeVerPagamento(eu, dados.chamados.find((c) => c.id === p.chamado_id))), [dados, eu]);
  const soma = (st: StatusPagamento) => { const l = visiveis.filter((p) => naAba(p.status, st)); return { n: l.length, total: l.reduce((s, p) => s + p.valor, 0), semValor: l.filter((p) => !(p.valor > 0)).length }; };
  const termo = busca.trim().toUpperCase();
  const lista = visiveis.filter((p) => naAba(p.status, aba) && (!termo || p.placa.includes(termo.replace(/[^A-Z0-9]/g, "")) || p.prestador_nome.toUpperCase().includes(termo) || String(p.numero) === termo || p.pedido_compra.toUpperCase().includes(termo)))
    .sort((a, b) => (a.status === "pendente" || a.status === "aprovado" ? a.criado_em.localeCompare(b.criado_em) : b.criado_em.localeCompare(a.criado_em)));

  const copiar = async (t: string) => { try { await navigator.clipboard.writeText(t); avisar("ok", "Chave PIX copiada."); } catch { avisar("erro", "Não foi possível copiar."); } };

  return (
    <div className="pagina financeiro">
      <div className="pagina-topo"><h1>Financeiro <small>· pagamentos a prestadores</small></h1>
        <span className="sub">{decide ? "Chegam aqui quando o time clica em Pagamento no card. Para confirmar, anexe o comprovante de pagamento e a nota fiscal; sem os dois, fica pendente." : "Acompanhe as solicitações dos seus atendimentos."}</span></div>

      <section className="kpis kpis-fin" aria-label="Resumo financeiro">
        {(["pendente", "pago", "recusado"] as const).map((st) => { const x = soma(st); return (
          <button key={st} className={`kpi fin-${st}${aba === st ? " ativo" : ""}`} onClick={() => setAba(st)}>
            <span className="kpi-valor">{x.n}</span><span className="kpi-rotulo">{NOME_STATUS_PAGAMENTO[st]}</span><span className="kpi-extra">{moeda(x.total)}{st === "pendente" && x.semValor ? ` + ${x.semValor} com valor na NF` : ""}</span>
          </button>); })}
      </section>

      <div className="fin-barra">
        <nav className="abas">{ABAS.map((a) => <button key={a.id || "todos"} className={aba === a.id ? "ativo" : ""} onClick={() => setAba(a.id)}>{a.nome}</button>)}</nav>
        <input type="search" className="fin-busca" placeholder="Placa, prestador, nº ou pedido" aria-label="Buscar solicitação" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>

      {lista.length === 0 ? <Vazio>Nenhuma solicitação {aba ? `“${NOME_STATUS_PAGAMENTO[aba]}”` : ""}.</Vazio> : (
        <div className="lista-pagamentos">
          {lista.map((p) => {
            const c = dados.chamados.find((x) => x.id === p.chamado_id);
            const v = dados.veiculos.find((x) => x.placa === p.placa);
            const tipo = dados.tipos_veiculo.find((t) => t.id === (c?.tipo_veiculo_id ?? v?.tipo_veiculo_id)) ?? dados.tipos_veiculo.find((t) => t.desenho === desenhoDoModelo(c?.modelo ?? "", c?.marca ?? ""));
            const filial = dados.filiais.find((x) => x.id === c?.filial_id);
            const ocorr = dados.tipos_ocorrencia.find((x) => x.id === c?.tipo_ocorrencia_id);
            const atendente = dados.usuarios.find((u) => u.id === c?.atendente_id);
            const anexos = dados.anexos.filter((a) => a.pagamento_id === p.id);
            return (
              <article key={p.id} className={`pg-card st-${p.status}`} data-pagamento={p.numero}>
                <div className="pg-veiculo">
                  <span className="cv-placa">{formatarPlaca(p.placa)}</span>
                  <FiguraVeiculo desenho={tipo?.desenho} largura={96} titulo={tipo?.nome} />
                  <dl>
                    <dt>O.S.</dt><dd>{c ? <a href={`#/chamados/${c.id}`}>#{c.numero}</a> : "—"}</dd>
                    <dt>Tipo</dt><dd>{tipo?.nome ?? "—"}</dd>
                    <dt>Filial</dt><dd>{filial?.cidade ?? "—"}</dd>
                    <dt>KM</dt><dd>{km(c?.km ?? v?.km ?? null)}</dd>
                    <dt>Motorista</dt><dd>{c?.motorista_nome || "—"}</dd>
                    <dt>Ocorrência</dt><dd>{ocorr?.nome ?? "—"}</dd>
                    <dt>Situação</dt><dd>{c ? nomeEtapa(c.etapa) : "—"}{c?.liberado_em ? ` em ${dataHora(c.liberado_em)}` : ""}</dd>
                    <dt>Atendente</dt><dd>{atendente?.nome ?? "—"}</dd>
                  </dl>
                </div>
                <div className="pg-prestador">
                  <div className="pg-cab"><strong>Pagamento #{p.numero}</strong><span className={`pg-status st-${p.status}`}>{NOME_STATUS_PAGAMENTO[p.status]}</span>{p.demo && <span className="mini-demo">EXEMPLO</span>}</div>
                  <div className="pg-valor">{p.valor > 0 ? moeda(p.valor) : <span className="sub">valor com a nota fiscal</span>}</div>
                  <dl>
                    <dt>Prestador</dt><dd><strong>{p.prestador_nome}</strong>{p.prestador_documento && <> · {p.prestador_documento}</>}{p.prestador_telefone && <> · {p.prestador_telefone}</>}</dd>
                    <dt>Serviço</dt><dd>{p.servico}</dd>
                    <dt>Categoria</dt><dd>{dados.categorias_despesa.find((k) => k.id === p.categoria_id)?.nome ?? "—"}</dd>
                    <dt>Forma</dt><dd>{p.faturado ? <span className="pg-forma-tag fat">Faturado{p.dias_faturado ? ` · ${p.dias_faturado} dias` : ""}</span> : <span className="pg-forma-tag pix">PIX</span>}</dd>
                    {!p.faturado && <><dt>PIX</dt><dd className="pg-pix">{p.pix_tipo ? NOME_PIX[p.pix_tipo] : ""}: <span className="mono">{p.pix_chave}</span> <button className="btn-link" onClick={() => copiar(p.pix_chave)}>Copiar</button></dd></>}
                    {p.faturado && <><dt>Vencimento</dt><dd>{p.vencimento ? data(p.vencimento) : "—"}</dd></>}
                    <dt>Nota fiscal</dt><dd>{p.nota_fiscal || "—"}</dd>
                    <dt>Pedido de compras</dt><dd>{p.pedido_compra || "Não tem"}</dd>
                    {p.observacao && <><dt>Observação</dt><dd>{p.observacao}</dd></>}
                    <dt>Solicitado por</dt><dd>{p.solicitante_nome} · {dataHora(p.criado_em)}</dd>
                    {p.decidido_por && <><dt>{p.status === "recusado" ? "Recusado por" : p.status === "pago" ? "Pago por" : "Aprovado por"}</dt><dd>{p.decidido_por} · {dataHora(p.pago_em ?? p.decidido_em)}</dd></>}
                    {p.motivo && <><dt>{p.status === "recusado" ? "Motivo" : "Obs. da decisão"}</dt><dd>{p.motivo}</dd></>}
                  </dl>
                  {(p.status === "pendente" || p.status === "aprovado" || p.status === "pago") && (
                    <div className="pg-falta" aria-label="Documentos do pagamento">
                      {DOCUMENTOS_PAGAMENTO.map((d) => { const tem = anexos.some((a) => a.documento === d.id); return <span key={d.id} className={tem ? "ok" : ""}>{tem ? "✓" : "✗"} {d.nome}</span>; })}
                    </div>
                  )}
                  {anexos.length > 0 && <ListaAnexos anexos={anexos} />}
                </div>
                {p.status === "pago" && (
                  <div className="pg-carimbo" aria-label="Pago"><span>✓ PAGO</span><small>{dataHora(p.pago_em)}</small><small>por {p.decidido_por}</small></div>
                )}
                {decide && (p.status === "pendente" || p.status === "aprovado") && (
                  <div className="pg-acoes">
                    <button className="btn btn-pri btn-pagar" onClick={() => setDecisao({ p, acao: "pagar" })}>$ Confirmar pagamento<small>comprovante e nota fiscal</small></button>
                    <button className="btn btn-perigo-sec" onClick={() => setDecisao({ p, acao: "recusar" })}>Recusar</button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      {decisao && <ModalDecisao p={decisao.p} acao={decisao.acao} aoFechar={() => setDecisao(null)} />}
    </div>
  );
}
