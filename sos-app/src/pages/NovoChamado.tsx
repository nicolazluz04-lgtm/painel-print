import { useMemo, useState } from "react";
import { Campo, SeletorArquivos } from "../components/ui";
import { normalizarPlaca, placaValida } from "../domain/regras";
import type { Prioridade } from "../domain/tipos";
import { useSOS } from "../data/store";
import { dataHora } from "../lib/formato";
import { coordenadaValida, minhaLocalizacao } from "../lib/geo";
import { irPara } from "../lib/rota";

export function NovoChamadoPagina() {
  const { dados, eu, abrirChamado, avisar } = useSOS();
  const params = new URLSearchParams(location.hash.split("?")[1] ?? "");
  const [placa, setPlaca] = useState(params.get("placa") ?? "");
  const [form, setForm] = useState(() => ({
    filial_id: eu.perfil === "filial" ? eu.filial_id ?? "" : "", motorista_nome: "", motorista_telefone: "", tipo_veiculo_id: "", km: "",
    local_descricao: "", lat: "", lng: "", tipo_ocorrencia_id: "", descricao: params.get("descricao") ?? "", atendente_id: "", prioridade: "media" as Prioridade,
  }));
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [buscandoGps, setBuscandoGps] = useState(false);
  const p = normalizarPlaca(placa);
  const veiculo = useMemo(() => dados.veiculos.find((v) => v.placa === p), [dados.veiculos, p]);
  const set = (x: Partial<typeof form>) => setForm((a) => ({ ...a, ...x }));
  const abertoNaPlaca = dados.chamados.find((c) => c.placa === p && c.etapa !== "encerrado" && c.etapa !== "cancelado");

  function usarVeiculo() {
    if (!veiculo) return;
    const mot = dados.motoristas.find((m) => m.id === veiculo.motorista_id);
    set({ filial_id: veiculo.filial_id ?? form.filial_id, tipo_veiculo_id: veiculo.tipo_veiculo_id ?? "", km: veiculo.km?.toString() ?? "",
      motorista_nome: mot?.nome ?? form.motorista_nome, motorista_telefone: mot?.telefone ?? form.motorista_telefone });
  }

  async function gps() {
    setBuscandoGps(true);
    try { const g = await minhaLocalizacao(); set({ lat: String(g.lat), lng: String(g.lng) }); avisar("info", `Localização obtida (precisão ~${g.precisao} m).`); }
    catch (e) { avisar("erro", (e as Error).message); }
    finally { setBuscandoGps(false); }
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    if (!placaValida(p)) return setErro("Placa inválida (ex.: ABC1234 ou ABC1D23).");
    if (!form.filial_id) return setErro("Escolha a filial.");
    if (!form.tipo_ocorrencia_id) return setErro("Escolha o tipo de ocorrência.");
    if (!form.descricao.trim()) return setErro("Descreva o problema.");
    const lat = form.lat ? Number(form.lat.replace(",", ".")) : null, lng = form.lng ? Number(form.lng.replace(",", ".")) : null;
    if ((lat != null || lng != null) && !(lat != null && lng != null && coordenadaValida(lat, lng))) return setErro("Coordenadas inválidas.");
    setEnviando(true);
    try {
      const c = await abrirChamado({
        veiculo_id: veiculo?.id ?? null, placa: p, filial_id: form.filial_id, motorista_nome: form.motorista_nome.trim(), motorista_telefone: form.motorista_telefone.trim(),
        tipo_veiculo_id: form.tipo_veiculo_id || null, km: form.km ? Number(form.km) : null, local_descricao: form.local_descricao.trim(), lat, lng,
        tipo_ocorrencia_id: form.tipo_ocorrencia_id, descricao: form.descricao.trim(), atendente_id: form.atendente_id || null, prioridade: form.prioridade,
      }, arquivos);
      avisar("ok", `Chamado #${c.numero} aberto.`);
      irPara(`chamados/${c.id}`);
    } catch (x) { setErro((x as Error).message); } finally { setEnviando(false); }
  }

  const filiais = eu.perfil === "filial" ? dados.filiais.filter((f) => f.id === eu.filial_id) : dados.filiais.filter((f) => f.ativo);
  return (
    <div className="pagina pagina-form">
      <div className="pagina-topo"><h1>Novo chamado SOS</h1><span className="sub">Número gerado automaticamente · abertura em {dataHora(new Date().toISOString())} por {eu.nome}</span></div>
      <form onSubmit={enviar} className="form-grade">
        <fieldset><legend>Veículo</legend>
          <Campo rotulo="Placa *" dica={veiculo ? "Veículo encontrado no cadastro." : p.length === 7 ? "Placa fora do cadastro de frota (será aberto assim mesmo)." : undefined}>
            <input list="placas" value={placa} onChange={(e) => setPlaca(e.target.value.toUpperCase())} onBlur={usarVeiculo} required maxLength={8} placeholder="ABC1D23" autoFocus />
            <datalist id="placas">{dados.veiculos.map((v) => <option key={v.id} value={v.placa} />)}</datalist>
          </Campo>
          {veiculo && <button type="button" className="btn btn-link" onClick={usarVeiculo}>Preencher com dados do cadastro</button>}
          {abertoNaPlaca && <p className="nota-alerta">Já existe o chamado <a href={`#/chamados/${abertoNaPlaca.id}`}>#{abertoNaPlaca.numero}</a> em aberto para esta placa.</p>}
          <Campo rotulo="Filial *"><select value={form.filial_id} onChange={(e) => set({ filial_id: e.target.value })} required>
            <option value="">Escolha…</option>{filiais.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></Campo>
          <Campo rotulo="Tipo de veículo"><select value={form.tipo_veiculo_id} onChange={(e) => set({ tipo_veiculo_id: e.target.value })}>
            <option value="">—</option>{dados.tipos_veiculo.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</select></Campo>
          <Campo rotulo="Quilometragem"><input type="number" min={0} inputMode="numeric" value={form.km} onChange={(e) => set({ km: e.target.value })} /></Campo>
        </fieldset>
        <fieldset><legend>Motorista</legend>
          <Campo rotulo="Nome"><input list="motoristas" value={form.motorista_nome} onChange={(e) => set({ motorista_nome: e.target.value })} />
            <datalist id="motoristas">{dados.motoristas.map((m) => <option key={m.id} value={m.nome} />)}</datalist></Campo>
          <Campo rotulo="Telefone"><input type="tel" value={form.motorista_telefone} onChange={(e) => set({ motorista_telefone: e.target.value })} placeholder="(00) 00000-0000" /></Campo>
        </fieldset>
        <fieldset><legend>Ocorrência</legend>
          <Campo rotulo="Tipo de ocorrência *"><select value={form.tipo_ocorrencia_id} onChange={(e) => set({ tipo_ocorrencia_id: e.target.value })} required>
            <option value="">Escolha…</option>{dados.tipos_ocorrencia.filter((t) => t.ativo).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</select></Campo>
          <Campo rotulo="Prioridade"><select value={form.prioridade} onChange={(e) => set({ prioridade: e.target.value as Prioridade })}>
            <option value="baixa">Baixa</option><option value="media">Média</option><option value="alta">Alta</option><option value="urgente">Urgente</option></select></Campo>
          <Campo rotulo="Descrição do problema *" largo><textarea rows={3} value={form.descricao} onChange={(e) => set({ descricao: e.target.value })} required /></Campo>
          {eu.perfil !== "filial" && (
            <Campo rotulo="Atendente responsável"><select value={form.atendente_id} onChange={(e) => set({ atendente_id: e.target.value })}>
              <option value="">Definir depois</option>{dados.usuarios.filter((u) => u.atendente && u.ativo && (eu.perfil === "supervisor" || u.id === eu.id)).map((u) => <option key={u.id} value={u.id}>● {u.nome}</option>)}</select></Campo>
          )}
        </fieldset>
        <fieldset><legend>Localização</legend>
          <Campo rotulo="Local (rodovia, km, cidade, referência)" largo><input value={form.local_descricao} onChange={(e) => set({ local_descricao: e.target.value })} /></Campo>
          <Campo rotulo="Latitude"><input inputMode="decimal" value={form.lat} onChange={(e) => set({ lat: e.target.value })} placeholder="-23.5505" /></Campo>
          <Campo rotulo="Longitude"><input inputMode="decimal" value={form.lng} onChange={(e) => set({ lng: e.target.value })} placeholder="-46.6333" /></Campo>
          <button type="button" className="btn btn-sec" onClick={gps} disabled={buscandoGps}>{buscandoGps ? "Obtendo…" : "⌖ Usar a localização deste aparelho"}</button>
        </fieldset>
        <fieldset><legend>Fotos e documentos</legend><SeletorArquivos arquivos={arquivos} aoMudar={setArquivos} /></fieldset>
        {erro && <p className="erro-texto" role="alert">{erro}</p>}
        <div className="form-acoes"><button type="button" className="btn btn-sec" onClick={() => history.back()}>Cancelar</button>
          <button className="btn btn-pri" disabled={enviando}>{enviando ? "Abrindo…" : "Abrir chamado"}</button></div>
      </form>
    </div>
  );
}
