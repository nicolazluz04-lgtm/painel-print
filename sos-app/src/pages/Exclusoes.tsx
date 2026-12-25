// Pedidos de exclusão: o atendente pede (O.S. ou cadastro) e o supervisor/administrador aprova (exclui de fato) ou recusa.
import { useState } from "react";
import { useSOS } from "../data/store";
import { podeExcluir } from "../domain/permissoes";
import type { SolicitacaoExclusao } from "../domain/tipos";
import { Modal, Vazio } from "../components/ui";
import { dataHora } from "../lib/formato";

const NOME_ALVO: Record<string, string> = { chamado: "O.S.", filiais: "Filial", motoristas: "Motorista", marcas: "Marca", modelos: "Modelo", tipos_veiculo: "Tipo de veículo",
  veiculos: "Veículo", tipos_ocorrencia: "Tipo de ocorrência", categorias_despesa: "Categoria de despesa", responsaveis: "Responsável", usuarios: "Pessoa" };
const NOME_STATUS = { pendente: "Pendente", aprovada: "Aprovada · excluído", recusada: "Recusada" };

export function Exclusoes() {
  const { dados, eu } = useSOS();
  const gestor = podeExcluir(eu);
  const [decidir, setDecidir] = useState<{ s: SolicitacaoExclusao; aprovar: boolean } | null>(null);
  const lista = [...dados.solicitacoes].filter((s) => gestor || s.solicitado_por === eu.id).sort((a, b) => (a.status === "pendente" ? 0 : 1) - (b.status === "pendente" ? 0 : 1) || b.criado_em.localeCompare(a.criado_em));
  const pendentes = lista.filter((s) => s.status === "pendente").length;
  return (
    <div className="pagina exclusoes">
      <div className="pagina-topo"><h1>Pedidos de exclusão</h1><span className="sub">{gestor ? `${pendentes} aguardando a sua decisão` : "Seus pedidos e a decisão do supervisor/administrador"}</span></div>
      <p className="nota-info">{gestor ? "Aprovar exclui o item de vez (a auditoria guarda uma cópia). Recusar mantém o item e avisa o motivo a quem pediu."
        : "Para pedir, abra a O.S. ou o cadastro e use \"Solicitar exclusão\". Só o supervisor e o administrador excluem."}</p>
      {!lista.length ? <Vazio>Nenhum pedido de exclusão.</Vazio> : (
        <table className="tabela">
          <thead><tr><th>Quando</th><th>Item</th><th>Motivo</th><th>Pedido por</th><th>Situação</th>{gestor && <th />}</tr></thead>
          <tbody>{lista.map((s) => (
            <tr key={s.id} className={`sol-${s.status}`}>
              <td>{dataHora(s.criado_em)}</td>
              <td><small>{NOME_ALVO[s.alvo_tipo] ?? s.alvo_tipo}</small><br />{s.alvo_tipo === "chamado" && s.status === "pendente" ? <a href={`#/chamados/${s.alvo_id}`}>{s.alvo_nome}</a> : s.alvo_nome}</td>
              <td>{s.motivo}</td>
              <td>{s.solicitado_nome}</td>
              <td><span className={`etiqueta sol-st-${s.status}`}>{NOME_STATUS[s.status]}</span>{s.decidido_nome && <small className="sol-decisao">{s.decidido_nome} · {dataHora(s.decidido_em)}{s.resposta ? ` · ${s.resposta}` : ""}</small>}</td>
              {gestor && <td>{s.status === "pendente" && <div className="sol-acoes">
                <button className="btn btn-perigo btn-mini" onClick={() => setDecidir({ s, aprovar: true })}>Aprovar e excluir</button>
                <button className="btn btn-sec btn-mini" onClick={() => setDecidir({ s, aprovar: false })}>Recusar</button></div>}</td>}
            </tr>
          ))}</tbody>
        </table>
      )}
      {decidir && <ModalDecidir {...decidir} aoFechar={() => setDecidir(null)} />}
    </div>
  );
}

function ModalDecidir({ s, aprovar, aoFechar }: { s: SolicitacaoExclusao; aprovar: boolean; aoFechar: () => void }) {
  const { decidirExclusao, avisar } = useSOS();
  const [resposta, setResposta] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function ok() {
    setSalvando(true);
    try { await decidirExclusao(s, aprovar, resposta); avisar("ok", aprovar ? `${s.alvo_nome} excluído.` : "Pedido recusado."); aoFechar(); }
    catch (e) { setErro((e as Error).message); setSalvando(false); }
  }
  return (
    <Modal largura={460} titulo={aprovar ? "Aprovar e excluir" : "Recusar o pedido"} aoFechar={aoFechar}
      rodape={<><button className="btn btn-sec" onClick={aoFechar}>Cancelar</button><button className={`btn ${aprovar ? "btn-perigo" : "btn-pri"}`} disabled={salvando} onClick={ok}>{salvando ? "Salvando…" : aprovar ? "Excluir de vez" : "Recusar"}</button></>}>
      <p><strong>{s.alvo_nome}</strong> · pedido de {s.solicitado_nome}: “{s.motivo}”.</p>
      {aprovar && <p className="nota-alerta">O item sai do sistema. A auditoria guarda uma cópia com o seu nome.</p>}
      <label className="campo"><span className="campo-rotulo">{aprovar ? "Observação (opcional)" : "Motivo da recusa *"}</span>
        <textarea rows={2} aria-label={aprovar ? "Observação" : "Motivo da recusa"} value={resposta} onChange={(e) => { setErro(""); setResposta(e.target.value); }} /></label>
      {erro && <p className="erro-texto" role="alert">{erro}</p>}
    </Modal>
  );
}
