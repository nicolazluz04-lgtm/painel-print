import { useMemo, useState } from "react";
import { Bolinha, Vazio } from "../components/ui";
import { formatarDuracao } from "../domain/alertas";
import { formatarPlaca, nomeEtapa, normalizarPlaca } from "../domain/regras";
import { useSOS } from "../data/store";
import { data, dataHora, moeda } from "../lib/formato";
import { exportarExcel, exportarPdf, type Tabela } from "../lib/exportar";
import { montarRelatorio, type FiltroRelatorio, type LinhaGrupo } from "../lib/relatorios";

const ABAS = [
  { id: "filial", nome: "Por filial" }, { id: "atendente", nome: "Por atendente" }, { id: "ocorrencia", nome: "Por tipo de ocorrência" },
  { id: "veiculo", nome: "Por veículo" }, { id: "custo", nome: "Custos" }, { id: "reincidencia", nome: "Reincidência por placa" }, { id: "chamados", nome: "Chamados (detalhe)" },
] as const;
type Aba = (typeof ABAS)[number]["id"];

const tempo = (m: number | null) => (m == null ? "—" : formatarDuracao(m));

export function Relatorios() {
  const { dados, avisar } = useSOS();
  const hoje = new Date();
  const [f, setF] = useState<FiltroRelatorio>({ de: new Date(hoje.getFullYear(), hoje.getMonth() - 2, 1).toISOString().slice(0, 10), ate: hoje.toISOString().slice(0, 10), filial: "", atendente: "", ocorrencia: "", placa: "" });
  const [aba, setAba] = useState<Aba>("filial");
  const [exportando, setExportando] = useState(false);
  const r = useMemo(() => montarRelatorio(dados, { ...f, placa: normalizarPlaca(f.placa) }), [dados, f]);
  const nome = (lista: { id: string; nome: string }[], id: string | null) => lista.find((x) => x.id === id)?.nome ?? "—";

  const grupo = (titulo: string, linhas: LinhaGrupo[], rotulo: string): Tabela => ({
    titulo, colunas: [rotulo, "Chamados", "Finalizados", "Tempo médio de atendimento", "Custo total (R$)", "Custo médio (R$)"],
    linhas: linhas.map((l) => [l.nome, l.chamados, l.finalizados, tempo(l.tempoMedioMin), l.custo, l.chamados ? Math.round((l.custo / l.chamados) * 100) / 100 : 0]),
  });
  const tabelas: Record<Aba, Tabela> = {
    filial: grupo("Por filial", r.porFilial, "Filial"),
    atendente: grupo("Por atendente", r.porAtendente, "Atendente"),
    ocorrencia: grupo("Por tipo de ocorrência", r.porOcorrencia, "Tipo de ocorrência"),
    veiculo: grupo("Por veículo", r.porVeiculo.map((l) => ({ ...l, nome: formatarPlaca(l.nome) })), "Placa"),
    custo: { titulo: "Custos por categoria", colunas: ["Categoria", "Valor (R$)", "% do total"], linhas: r.porCategoria.map((c) => [c.nome, c.valor, r.resumo.custoTotal ? `${((c.valor / r.resumo.custoTotal) * 100).toFixed(1)}%` : "—"]) },
    reincidencia: { titulo: "Reincidência por placa", colunas: ["Placa", "Chamados", "Reportes", "Total", "Última ocorrência"], linhas: r.reincidencia.map((x) => [formatarPlaca(x.placa), x.chamados, x.reportes, x.total, dataHora(x.ultima)]) },
    chamados: { titulo: "Chamados", colunas: ["Nº", "Placa", "Filial", "Ocorrência", "Atendente", "Etapa", "Abertura", "Liberação", "Tempo", "Custo (R$)"],
      linhas: r.chamados.map((c) => {
        const custo = r.custos.filter((x) => x.chamado_id === c.id).reduce((s, x) => s + x.valor, 0);
        const t = c.liberado_em ? Math.round((Date.parse(c.liberado_em) - Date.parse(c.aberto_em)) / 60000) : null;
        return [c.numero, formatarPlaca(c.placa), nome(dados.filiais, c.filial_id), nome(dados.tipos_ocorrencia, c.tipo_ocorrencia_id), nome(dados.usuarios, c.atendente_id), nomeEtapa(c.etapa), dataHora(c.aberto_em), dataHora(c.liberado_em), tempo(t), custo];
      }) },
  };
  const cabecalho = [
    `Período: ${data(f.de)} a ${data(f.ate)}${f.filial ? ` · Filial: ${nome(dados.filiais, f.filial)}` : ""}${f.atendente ? ` · Atendente: ${nome(dados.usuarios, f.atendente)}` : ""}${f.ocorrencia ? ` · Ocorrência: ${nome(dados.tipos_ocorrencia, f.ocorrencia)}` : ""}${f.placa ? ` · Placa: ${f.placa}` : ""}`,
    `Chamados: ${r.resumo.chamados} · Finalizados: ${r.resumo.finalizados} · Tempo médio: ${tempo(r.resumo.tempoMedioMin)} · Custo total: ${moeda(r.resumo.custoTotal)}`,
    `Gerado em ${dataHora(new Date().toISOString())}${dados.chamados.some((c) => c.demo) ? " · CONTÉM DADOS FICTÍCIOS DE DEMONSTRAÇÃO" : ""}`,
  ];
  async function exportar(tipo: "xlsx" | "pdf") {
    setExportando(true);
    try {
      const nomeArq = `relatorio-sos-${f.de}-a-${f.ate}`;
      const todas = ABAS.map((a) => tabelas[a.id]);
      if (tipo === "xlsx") await exportarExcel(nomeArq, todas, cabecalho);
      else await exportarPdf(nomeArq, "Relatório Gestão SOS", todas.filter((t) => t.titulo !== "Chamados" || t.linhas.length <= 300), cabecalho);
      avisar("ok", "Relatório exportado.");
    } catch (e) { avisar("erro", `Falha ao exportar: ${(e as Error).message}`); } finally { setExportando(false); }
  }

  const t = tabelas[aba];
  const maxBarra = Math.max(1, ...t.linhas.map((l) => Number(l[1]) || 0));
  return (
    <div className="pagina">
      <div className="pagina-topo"><h1>Custos e relatórios</h1>
        <div className="acoes-export">
          <button className="btn btn-sec" disabled={exportando} onClick={() => exportar("xlsx")}>⤓ Excel</button>
          <button className="btn btn-sec" disabled={exportando} onClick={() => exportar("pdf")}>⤓ PDF</button>
        </div>
      </div>
      <div className="barra-filtros">
        <span className="periodo"><input type="date" aria-label="De" value={f.de} onChange={(e) => setF({ ...f, de: e.target.value })} /><span>a</span>
          <input type="date" aria-label="Até" value={f.ate} onChange={(e) => setF({ ...f, ate: e.target.value })} /></span>
        <select aria-label="Filial" value={f.filial} onChange={(e) => setF({ ...f, filial: e.target.value })}><option value="">Todas as filiais</option>{dados.filiais.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
        <select aria-label="Atendente" value={f.atendente} onChange={(e) => setF({ ...f, atendente: e.target.value })}><option value="">Todos os atendentes</option>{dados.usuarios.filter((u) => u.atendente).map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select>
        <select aria-label="Tipo de ocorrência" value={f.ocorrencia} onChange={(e) => setF({ ...f, ocorrencia: e.target.value })}><option value="">Todas as ocorrências</option>{dados.tipos_ocorrencia.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
        <input type="search" className="filtro-placa" placeholder="Placa" aria-label="Placa" value={f.placa} onChange={(e) => setF({ ...f, placa: e.target.value.toUpperCase() })} />
      </div>
      <section className="kpis kpis-rel">
        <div className="kpi"><span className="kpi-valor">{r.resumo.chamados}</span><span className="kpi-rotulo">Chamados no período</span></div>
        <div className="kpi"><span className="kpi-valor">{r.resumo.finalizados}</span><span className="kpi-rotulo">Liberados/encerrados</span></div>
        <div className="kpi"><span className="kpi-valor">{tempo(r.resumo.tempoMedioMin)}</span><span className="kpi-rotulo">Tempo médio de atendimento</span></div>
        <div className="kpi"><span className="kpi-valor">{moeda(r.resumo.custoTotal)}</span><span className="kpi-rotulo">Custo total</span></div>
        <div className="kpi"><span className="kpi-valor">{moeda(r.resumo.custoMedio)}</span><span className="kpi-rotulo">Custo médio por chamado</span></div>
      </section>
      <nav className="abas">{ABAS.map((a) => <button key={a.id} className={aba === a.id ? "ativo" : ""} onClick={() => setAba(a.id)}>{a.nome}</button>)}</nav>
      {t.linhas.length ? (
        <div className="tabela-rolagem"><table className="tabela">
          <thead><tr>{t.colunas.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>{t.linhas.map((l, i) => (
            <tr key={i}>{l.map((v, j) => (
              <td key={j} className={typeof v === "number" ? "num" : ""}>
                {aba === "atendente" && j === 0 && <Bolinha cor={r.porAtendente[i]?.cor ?? "#94a3b8"} />}{" "}
                {typeof v === "number" && (t.colunas[j].includes("R$")) ? moeda(v) : String(v)}
                {j === 1 && ["filial", "atendente", "ocorrencia", "veiculo"].includes(aba) && <span className="barra" style={{ width: `${(Number(v) / maxBarra) * 100}%` }} />}
              </td>))}</tr>))}</tbody>
        </table></div>
      ) : <Vazio>Sem dados no período.</Vazio>}
    </div>
  );
}
