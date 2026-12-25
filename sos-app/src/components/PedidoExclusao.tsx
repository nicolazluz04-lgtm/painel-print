// Pedido de exclusão (atendente) e exclusão direta de O.S. (supervisor/administrador). Ambos pedem o motivo e ficam na auditoria.
import { useState } from "react";
import { useSOS } from "../data/store";
import { Modal } from "./ui";

export function ModalPedirExclusao({ alvo, aoFechar }: { alvo: { tipo: string; id: string; nome: string }; aoFechar: () => void }) {
  const { solicitarExclusao, avisar } = useSOS();
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function enviar() {
    setSalvando(true);
    try { await solicitarExclusao(alvo, motivo); avisar("ok", "Pedido de exclusão enviado ao supervisor/administrador."); aoFechar(); }
    catch (e) { setErro((e as Error).message); setSalvando(false); }
  }
  return (
    <Modal largura={460} titulo="Solicitar exclusão" aoFechar={aoFechar}
      rodape={<><button className="btn btn-sec" onClick={aoFechar}>Cancelar</button><button className="btn btn-perigo" disabled={salvando} onClick={enviar}>{salvando ? "Enviando…" : "Enviar pedido"}</button></>}>
      <p>Pedir a exclusão de <strong>{alvo.nome}</strong>. Quem decide é o supervisor ou o administrador; até lá nada é apagado.</p>
      <label className="campo"><span className="campo-rotulo">Motivo *</span>
        <textarea rows={3} aria-label="Motivo da exclusão" value={motivo} onChange={(e) => { setErro(""); setMotivo(e.target.value); }} placeholder="Ex.: O.S. aberta em duplicidade" /></label>
      {erro && <p className="erro-texto" role="alert">{erro}</p>}
    </Modal>
  );
}

export function ModalExcluirChamado({ chamado, aoFechar, aoExcluir }: { chamado: import("../domain/tipos").Chamado; aoFechar: () => void; aoExcluir: () => void }) {
  const { excluirChamado, avisar } = useSOS();
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function excluir() {
    setSalvando(true);
    try { await excluirChamado(chamado, motivo); avisar("ok", `O.S. #${chamado.numero} excluída (registrada na auditoria).`); aoExcluir(); }
    catch (e) { setErro((e as Error).message); setSalvando(false); }
  }
  return (
    <Modal largura={460} titulo={`Excluir a O.S. #${chamado.numero}`} aoFechar={aoFechar}
      rodape={<><button className="btn btn-sec" onClick={aoFechar}>Cancelar</button><button className="btn btn-perigo" disabled={salvando} onClick={excluir}>{salvando ? "Excluindo…" : "Excluir de vez"}</button></>}>
      <p>A O.S., a linha do tempo, os anexos, custos e posições dela saem do sistema. A auditoria guarda uma cópia com o seu nome e o motivo.</p>
      <label className="campo"><span className="campo-rotulo">Motivo *</span>
        <textarea rows={3} aria-label="Motivo da exclusão" value={motivo} onChange={(e) => { setErro(""); setMotivo(e.target.value); }} /></label>
      {erro && <p className="erro-texto" role="alert">{erro}</p>}
    </Modal>
  );
}
