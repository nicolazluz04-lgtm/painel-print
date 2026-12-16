// REPORTAR VEÍCULO (item 7): placa → cadastro → histórico → novo reporte (usuário logado, anexos, campos livres).
import { useMemo, useState } from "react";
import { ListaAnexos } from "../components/Anexos";
import { Bolinha, Campo, SeletorArquivos, Vazio } from "../components/ui";
import { VehicleIcon } from "../components/VehicleIcon";
import { formatarPlaca, nomeEtapa, normalizarPlaca, placaValida } from "../domain/regras";
import { useSOS } from "../data/store";
import { dataHora, km } from "../lib/formato";
import { irPara } from "../lib/rota";

export function Reportar({ placaInicial }: { placaInicial?: string }) {
  const { dados, eu, reportar, avisar } = useSOS();
  const [busca, setBusca] = useState(placaInicial ?? "");
  const [placa, setPlaca] = useState(placaInicial ? normalizarPlaca(placaInicial) : "");
  const [erro, setErro] = useState("");
  const veiculo = useMemo(() => dados.veiculos.find((v) => v.placa === placa), [dados.veiculos, placa]);

  function consultar(e: React.FormEvent) {
    e.preventDefault();
    const p = normalizarPlaca(busca);
    if (!placaValida(p)) return setErro("Placa inválida (ex.: ABC1234 ou ABC1D23).");
    setErro(""); setPlaca(p); history.replaceState(null, "", `#/reportar/${p}`);
  }

  const chamados = dados.chamados.filter((c) => c.placa === placa).sort((a, b) => b.aberto_em.localeCompare(a.aberto_em));
  const reportes = dados.reportes.filter((r) => r.placa === placa).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  const historico = [
    ...chamados.map((c) => ({ quando: c.aberto_em, tipo: "chamado" as const, c })),
    ...reportes.map((r) => ({ quando: r.criado_em, tipo: "reporte" as const, r })),
  ].sort((a, b) => b.quando.localeCompare(a.quando));
  const tipo = dados.tipos_veiculo.find((t) => t.id === veiculo?.tipo_veiculo_id);

  return (
    <div className="pagina">
      <div className="pagina-topo"><h1>⚑ Reportar veículo</h1></div>
      <form className="busca-placa" onSubmit={consultar}>
        <label className="campo"><span className="campo-rotulo">1. Placa do veículo</span>
          <input value={busca} onChange={(e) => setBusca(e.target.value.toUpperCase())} placeholder="ABC1D23" maxLength={8} autoFocus aria-label="Placa" /></label>
        <button className="btn btn-pri">Consultar</button>
        {erro && <p className="erro-texto" role="alert">{erro}</p>}
      </form>

      {placa && (
        <div className="reportar-grade">
          <section className="bloco">
            <h2>2. Cadastro</h2>
            {veiculo ? (
              <div className="ficha-veiculo">
                <VehicleIcon desenho={tipo?.desenho} largura={110} titulo={tipo?.nome} />
                <dl className="dados-lista">
                  <dt>Placa</dt><dd className="mono forte">{formatarPlaca(veiculo.placa)}</dd>
                  <dt>Marca / modelo</dt><dd>{dados.marcas.find((m) => m.id === veiculo.marca_id)?.nome} {dados.modelos.find((m) => m.id === veiculo.modelo_id)?.nome}</dd>
                  <dt>Ano</dt><dd>{veiculo.ano ?? "—"}</dd><dt>Tipo</dt><dd>{tipo?.nome ?? "—"}</dd>
                  <dt>Filial</dt><dd>{dados.filiais.find((f) => f.id === veiculo.filial_id)?.nome ?? "—"}</dd>
                  <dt>Quilometragem</dt><dd>{km(veiculo.km)}</dd>
                  <dt>Motorista</dt><dd>{dados.motoristas.find((m) => m.id === veiculo.motorista_id)?.nome ?? "—"}</dd>
                  <dt>Situação</dt><dd>{veiculo.situacao}</dd>
                </dl>
              </div>
            ) : <p className="nota-alerta">Placa {formatarPlaca(placa)} não encontrada no cadastro {eu.perfil === "filial" ? "da sua filial" : "da frota"}. O reporte pode ser registrado mesmo assim.</p>}
            <h2>3. Histórico de ocorrências ({historico.length})</h2>
            {historico.length >= 2 && <p className="nota-alerta">Reincidência: {historico.length} ocorrências registradas para esta placa.</p>}
            {historico.length ? (
              <ol className="historico-placa">
                {historico.map((h) => h.tipo === "chamado" ? (
                  <li key={h.c.id}><span className="etiqueta">Chamado</span> <a href={`#/chamados/${h.c.id}`}>#{h.c.numero}</a> · {dataHora(h.quando)} · {dados.tipos_ocorrencia.find((t) => t.id === h.c.tipo_ocorrencia_id)?.nome} · {nomeEtapa(h.c.etapa)}<p>{h.c.descricao}</p></li>
                ) : (
                  <li key={h.r.id}><span className="etiqueta reporte">Reporte</span> {dataHora(h.quando)} · {h.r.usuario_nome} · {dados.tipos_ocorrencia.find((t) => t.id === h.r.tipo_ocorrencia_id)?.nome}
                    <p>{h.r.descricao}</p>
                    {h.r.campos.length > 0 && <ul className="campos-livres">{h.r.campos.map((x, i) => <li key={i}><strong>{x.nome}:</strong> {x.valor}</li>)}</ul>}
                    <ListaAnexos anexos={dados.anexos.filter((a) => a.reporte_id === h.r.id)} />
                  </li>
                ))}
              </ol>
            ) : <Vazio>Nenhuma ocorrência anterior.</Vazio>}
          </section>
          <NovoReporte placa={placa} veiculoId={veiculo?.id ?? null} aoSalvar={async (dadosReporte, arquivos, abrirChamado) => {
            const r = await reportar({ ...dadosReporte, placa, veiculo_id: veiculo?.id ?? null, chamado_id: null }, arquivos);
            avisar("ok", "Reporte registrado no histórico da placa.");
            if (abrirChamado) irPara(`chamados/novo?placa=${placa}&descricao=${encodeURIComponent(r.descricao)}`);
          }} />
        </div>
      )}
    </div>
  );
}

function NovoReporte({ placa, aoSalvar }: { placa: string; veiculoId: string | null;
  aoSalvar: (d: { tipo_ocorrencia_id: string | null; descricao: string; campos: { nome: string; valor: string }[] }, arquivos: File[], abrirChamado: boolean) => Promise<void> }) {
  const { dados, eu } = useSOS();
  const [tipo, setTipo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [campos, setCampos] = useState<{ nome: string; valor: string }[]>([]);
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [abrir, setAbrir] = useState(false);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!descricao.trim()) return setErro("Descreva o que aconteceu.");
    setErro(""); setEnviando(true);
    try {
      await aoSalvar({ tipo_ocorrencia_id: tipo || null, descricao: descricao.trim(), campos: campos.filter((c) => c.nome.trim() && c.valor.trim()) }, arquivos, abrir);
      setDescricao(""); setCampos([]); setArquivos([]); setTipo("");
    } catch (x) { setErro((x as Error).message); } finally { setEnviando(false); }
  }
  return (
    <form className="bloco" onSubmit={salvar}>
      <h2>4. Novo reporte · {formatarPlaca(placa)}</h2>
      <p className="quem-reporta"><Bolinha cor={eu.cor} /> Registrado por <strong>{eu.nome}</strong> (usuário logado) · {dataHora(new Date().toISOString())}</p>
      <div className="form-grade compacta">
        <Campo rotulo="Tipo de ocorrência"><select value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">—</option>
          {dados.tipos_ocorrencia.filter((t) => t.ativo).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</select></Campo>
        <Campo rotulo="Descrição *" largo><textarea rows={4} value={descricao} onChange={(e) => setDescricao(e.target.value)} /></Campo>
        <div className="largo campos-personalizados">
          <span className="campo-rotulo">Campos personalizados</span>
          {campos.map((c, i) => (
            <div key={i} className="linha-campo">
              <input placeholder="Campo (ex.: Ponto de parada)" value={c.nome} onChange={(e) => setCampos(campos.map((x, j) => j === i ? { ...x, nome: e.target.value } : x))} aria-label="Nome do campo" />
              <input placeholder="Valor" value={c.valor} onChange={(e) => setCampos(campos.map((x, j) => j === i ? { ...x, valor: e.target.value } : x))} aria-label="Valor do campo" />
              <button type="button" className="btn-icone" onClick={() => setCampos(campos.filter((_, j) => j !== i))} aria-label="Remover campo">✕</button>
            </div>
          ))}
          <button type="button" className="btn btn-link" onClick={() => setCampos([...campos, { nome: "", valor: "" }])}>+ Adicionar campo</button>
        </div>
        <div className="largo"><SeletorArquivos arquivos={arquivos} aoMudar={setArquivos} /></div>
        <label className="check largo"><input type="checkbox" checked={abrir} onChange={(e) => setAbrir(e.target.checked)} /> Abrir também um chamado SOS para este veículo</label>
      </div>
      {erro && <p className="erro-texto" role="alert">{erro}</p>}
      <div className="form-acoes"><button className="btn btn-reportar" disabled={enviando}>{enviando ? "Salvando…" : "Registrar reporte"}</button></div>
    </form>
  );
}
