import { useState } from "react";
import { Modal, Vazio } from "../components/ui";
import type { Auditoria } from "../domain/tipos";
import { useSOS } from "../data/store";
import { dataHora } from "../lib/formato";

const ACAO: Record<string, string> = { inserir: "Inclusão", alterar: "Alteração", excluir: "Exclusão", corrigir: "Correção" };

/** Campos que mudaram entre antes e depois. */
function diferencas(a: Auditoria) {
  const antes = (a.antes ?? {}) as Record<string, unknown>, depois = (a.depois ?? {}) as Record<string, unknown>;
  return [...new Set([...Object.keys(antes), ...Object.keys(depois)])].filter((k) => JSON.stringify(antes[k]) !== JSON.stringify(depois[k]))
    .map((k) => ({ campo: k, antes: antes[k], depois: depois[k] }));
}

export function AuditoriaPagina() {
  const { dados } = useSOS();
  const [busca, setBusca] = useState("");
  const [ver, setVer] = useState<Auditoria | null>(null);
  const lista = dados.auditoria.filter((a) => !busca || `${a.usuario_nome} ${a.entidade} ${a.acao} ${a.entidade_id}`.toLowerCase().includes(busca.toLowerCase())).slice(0, 500);
  return (
    <div className="pagina">
      <div className="pagina-topo"><h1>Auditoria</h1><span className="sub">Toda inclusão, alteração, exclusão e correção. Registros de auditoria não podem ser alterados.</span></div>
      <div className="barra-filtros"><input type="search" placeholder="Buscar por usuário, tabela ou ação" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar" /></div>
      {lista.length ? (
        <div className="tabela-rolagem"><table className="tabela">
          <thead><tr><th>Quando</th><th>Usuário</th><th>Ação</th><th>Registro</th><th>Campos alterados</th></tr></thead>
          <tbody>{lista.map((a) => (
            <tr key={a.id} className="clicavel" onClick={() => setVer(a)}><td>{dataHora(a.criado_em)}</td><td>{a.usuario_nome}</td><td>{ACAO[a.acao] ?? a.acao}</td>
              <td>{a.entidade.replace(/^sos_/, "")} <small className="mono">{String(a.entidade_id).slice(0, 8)}</small></td>
              <td>{a.acao === "alterar" ? diferencas(a).map((d) => d.campo).join(", ") : "—"}</td></tr>
          ))}</tbody>
        </table></div>
      ) : <Vazio>Nenhum registro de auditoria.</Vazio>}
      {ver && (
        <Modal titulo={`${ACAO[ver.acao] ?? ver.acao} · ${ver.entidade}`} aoFechar={() => setVer(null)}>
          <p>{ver.usuario_nome} · {dataHora(ver.criado_em)}</p>
          <table className="tabela compacta"><thead><tr><th>Campo</th><th>Antes</th><th>Depois</th></tr></thead>
            <tbody>{diferencas(ver).map((d) => <tr key={d.campo}><td>{d.campo}</td><td className="mono">{JSON.stringify(d.antes) ?? "—"}</td><td className="mono">{JSON.stringify(d.depois) ?? "—"}</td></tr>)}</tbody></table>
        </Modal>
      )}
    </div>
  );
}
