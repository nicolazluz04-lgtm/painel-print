// Pop-up de reporte aberto direto do card: a pessoa escreve livremente e o texto fica gravado
// no histórico da placa com o nome de quem está logado, data e hora. Reportes não podem ser apagados.
import { useState } from "react";
import { useSOS } from "../data/store";
import { formatarPlaca } from "../domain/regras";
import type { Chamado } from "../domain/tipos";
import { dataHora } from "../lib/formato";
import { ListaAnexos } from "./Anexos";
import { Modal, SeletorArquivos } from "./ui";

export function ModalReporteRapido({ placa, veiculoId = null, c = null, aoFechar }: { placa: string; veiculoId?: string | null; c?: Chamado | null; aoFechar: () => void }) {
  const { dados, eu, reportar, avisar } = useSOS();
  const [texto, setTexto] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [salvando, setSalvando] = useState(false);
  const anteriores = dados.reportes.filter((r) => r.placa === placa).sort((a, b) => b.criado_em.localeCompare(a.criado_em));

  async function salvar() {
    if (!texto.trim()) return;
    setSalvando(true);
    try {
      await reportar({ placa, veiculo_id: c?.veiculo_id ?? veiculoId, chamado_id: c?.id ?? null, tipo_ocorrencia_id: null, descricao: texto.trim(), campos: [] }, arquivos);
      avisar("ok", `Report de ${eu.nome} registrado na placa ${formatarPlaca(placa)}.`);
      setTexto(""); setArquivos([]);
    } catch (e) {
      avisar("erro", (e as Error).message);
    } finally { setSalvando(false); }
  }

  return (
    <Modal largura={560} aoFechar={aoFechar} titulo={<>Report · <span className="mono">{formatarPlaca(placa)}</span>{c && <small className="sub"> OS #{c.numero}</small>}</>}
      rodape={<>
        <button className="btn btn-sec" onClick={aoFechar}>Fechar</button>
        <button className="btn btn-pri" disabled={!texto.trim() || salvando} onClick={salvar}>{salvando ? "Salvando…" : "Registrar report"}</button>
      </>}>
      <div className="rr-autor">
        <span className="rr-avatar" style={{ background: eu.cor || "var(--primaria)" }}>{eu.nome.slice(0, 1)}</span>
        <div><strong>{eu.nome}</strong><small className="sub"> · será registrado com seu nome, data e hora</small></div>
      </div>
      <textarea className="rr-texto" rows={5} autoFocus placeholder="Escreva o andamento do carro: o que aconteceu, o que foi feito, o que falta…"
        value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Texto do reporte" />
      <SeletorArquivos arquivos={arquivos} aoMudar={setArquivos} />
      <h3>Reports desta placa ({anteriores.length})</h3>
      {anteriores.length === 0 ? <p className="sub">Nenhum report ainda.</p> : (
        <ul className="rr-lista">
          {anteriores.map((r) => (
            <li key={r.id}>
              <div className="rr-cab"><strong>{r.usuario_nome}</strong><span className="sub">{dataHora(r.criado_em)}</span></div>
              <p>{r.descricao}</p>
              <ListaAnexos anexos={dados.anexos.filter((a) => a.reporte_id === r.id)} />
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
