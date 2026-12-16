// Frota (item 11): veículos e dados cadastrais, com as ilustrações técnicas por tipo.
import { useMemo, useState } from "react";
import { Vazio } from "../components/ui";
import { ModalReporteRapido } from "../components/ModalReporteRapido";
import { VehicleIcon } from "../components/VehicleIcon";
import { podeEditarCadastros } from "../domain/permissoes";
import { chamadoAberto, formatarPlaca, nomeEtapa, normalizarPlaca } from "../domain/regras";
import { useSOS } from "../data/store";
import { km } from "../lib/formato";
import { irPara } from "../lib/rota";

const SITUACAO = { ativo: "Ativo", manutencao: "Em manutenção", inativo: "Inativo" };

export function Frota() {
  const { dados, eu } = useSOS();
  const [filial, setFilial] = useState("");
  const [tipo, setTipo] = useState("");
  const [situacao, setSituacao] = useState("");
  const [placa, setPlaca] = useState("");
  const [report, setReport] = useState<{ placa: string; id: string } | null>(null);
  const veiculos = useMemo(() => {
    const p = normalizarPlaca(placa);
    return dados.veiculos.filter((v) => (eu.perfil !== "filial" || v.filial_id === eu.filial_id)
      && (!filial || v.filial_id === filial) && (!tipo || v.tipo_veiculo_id === tipo) && (!situacao || v.situacao === situacao) && (!p || v.placa.includes(p)))
      .sort((a, b) => a.placa.localeCompare(b.placa));
  }, [dados.veiculos, eu, filial, tipo, situacao, placa]);
  const contagem = (id: string) => dados.veiculos.filter((v) => v.tipo_veiculo_id === id && (eu.perfil !== "filial" || v.filial_id === eu.filial_id)).length;

  return (
    <div className="pagina">
      <div className="pagina-topo"><h1>Frota <small>({veiculos.length})</small></h1>
        {podeEditarCadastros(eu) && <button className="btn btn-pri" onClick={() => irPara("cadastros/veiculos/novo")}>+ Cadastrar veículo</button>}</div>
      <div className="tipos-frota" role="group" aria-label="Tipos de veículo">
        {dados.tipos_veiculo.map((t) => (
          <button key={t.id} className={`tipo-frota${tipo === t.id ? " ativo" : ""}`} onClick={() => setTipo(tipo === t.id ? "" : t.id)}>
            <VehicleIcon desenho={t.desenho} largura={72} titulo={t.nome} /><span>{t.nome}</span><small>{contagem(t.id)}</small>
          </button>
        ))}
      </div>
      <div className="barra-filtros">
        {eu.perfil !== "filial" && <select aria-label="Filial" value={filial} onChange={(e) => setFilial(e.target.value)}><option value="">Todas as filiais</option>{dados.filiais.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select>}
        <select aria-label="Situação" value={situacao} onChange={(e) => setSituacao(e.target.value)}><option value="">Todas as situações</option>{Object.entries(SITUACAO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <input type="search" className="filtro-placa" placeholder="Placa" aria-label="Placa" value={placa} onChange={(e) => setPlaca(e.target.value.toUpperCase())} />
      </div>
      {veiculos.length ? (
        <div className="grade-frota">
          {veiculos.map((v) => {
            const t = dados.tipos_veiculo.find((x) => x.id === v.tipo_veiculo_id);
            const aberto = dados.chamados.find((c) => c.placa === v.placa && chamadoAberto(c));
            const ocorrencias = dados.chamados.filter((c) => c.placa === v.placa).length + dados.reportes.filter((r) => r.placa === v.placa).length;
            return (
              <article key={v.id} className={`card-frota sit-${v.situacao}`}>
                <header><span className="cv-placa">{formatarPlaca(v.placa)}</span><span className={`etiqueta sit-${v.situacao}`}>{SITUACAO[v.situacao]}</span></header>
                <VehicleIcon desenho={t?.desenho} largura={96} titulo={t?.nome} />
                <dl className="cf-dados">
                  <dt>Tipo</dt><dd>{t?.nome ?? "—"}</dd>
                  <dt>Modelo</dt><dd>{dados.marcas.find((m) => m.id === v.marca_id)?.nome} {dados.modelos.find((m) => m.id === v.modelo_id)?.nome} {v.ano ?? ""}</dd>
                  <dt>Filial</dt><dd>{dados.filiais.find((f) => f.id === v.filial_id)?.cidade ?? "—"}</dd>
                  <dt>KM</dt><dd>{km(v.km)}</dd>
                  <dt>Motorista</dt><dd>{dados.motoristas.find((m) => m.id === v.motorista_id)?.nome ?? "—"}</dd>
                </dl>
                {aberto ? <a className="cf-chamado" href={`#/chamados/${aberto.id}`}>SOS #{aberto.numero} · {nomeEtapa(aberto.etapa)}</a> : <span className="cf-sem">Sem chamado aberto</span>}
                <footer>
                  <button className="cv-btn-reporte" onClick={() => setReport({ placa: v.placa, id: v.id })}>✎ Report ({ocorrencias})</button>
                  {podeEditarCadastros(eu) && <a href={`#/cadastros/veiculos/${v.id}`}>Editar</a>}
                  {v.demo && <span className="mini-demo">EX</span>}
                </footer>
              </article>
            );
          })}
        </div>
      ) : <Vazio>Nenhum veículo.</Vazio>}
      {report && <ModalReporteRapido placa={report.placa} veiculoId={report.id} aoFechar={() => setReport(null)} />}
    </div>
  );
}
