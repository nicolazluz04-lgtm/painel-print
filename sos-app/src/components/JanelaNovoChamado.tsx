// Janela de abertura de O.S. (chamado SOS): placa com consulta à Sascar (modelo e KM), carregado/vazio,
// as 14 filiais fixas, ocorrência, motorista, local e fotos. Abre por cima da tela atual.
import { useEffect, useMemo, useRef, useState } from "react";
import { Campo, Modal, SeletorArquivos } from "./ui";
import { pendenciaAbertura } from "../domain/abertura";
import { FILIAIS_PRINT } from "../domain/filiais";
import { normalizarPlaca, placaValida } from "../domain/regras";
import { NOME_CARGA, type Carga, type Prioridade } from "../domain/tipos";
import { useSOS } from "../data/store";
import { dataHora, km as fmtKm } from "../lib/formato";
import { coordenadaValida, minhaLocalizacao } from "../lib/geo";
import { irPara } from "../lib/rota";
import { consultarPlacaSascar, type ConsultaSascar } from "../lib/sascar";

type Estado = { tipo: "ocioso" } | { tipo: "buscando" } | { tipo: "ok"; r: ConsultaSascar } | { tipo: "erro"; msg: string };

export function JanelaNovoChamado({ aoFechar, placaInicial = "", descricaoInicial = "" }: { aoFechar: () => void; placaInicial?: string; descricaoInicial?: string }) {
  const { dados, eu, arm, abrirChamado, avisar } = useSOS();
  const [placa, setPlaca] = useState(placaInicial);
  const [form, setForm] = useState(() => ({
    filial_id: eu.perfil === "filial" ? eu.filial_id ?? "" : "", carga: "" as Carga | "", modelo: "", km: "", tipo_veiculo_id: "",
    motorista_nome: "", motorista_telefone: "", local_descricao: "", lat: "", lng: "",
    tipo_ocorrencia_id: "", descricao: descricaoInicial, atendente_id: "", prioridade: "media" as Prioridade,
  }));
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [gpsBuscando, setGpsBuscando] = useState(false);
  const [sascar, setSascar] = useState<Estado>({ tipo: "ocioso" });
  const digitou = useRef({ modelo: false, km: false });
  const set = (x: Partial<typeof form>) => setForm((a) => ({ ...a, ...x }));

  const p = normalizarPlaca(placa);
  const valida = placaValida(p);
  const veiculo = useMemo(() => dados.veiculos.find((v) => v.placa === p), [dados.veiculos, p]);
  const abertoNaPlaca = dados.chamados.find((c) => c.placa === p && c.etapa !== "encerrado" && c.etapa !== "cancelado");

  // Filiais: as 14 fixas da Print (com o nome que estiver no cadastro, se foi ajustado).
  const filiais = FILIAIS_PRINT.map((f) => dados.filiais.find((x) => x.id === f.id) ?? f);

  // Placa completa → consulta a Sascar (e completa com o cadastro de frota, se houver).
  useEffect(() => {
    // placa nova: limpa o que veio da consulta anterior (o que a pessoa digitou fica)
    setForm((a) => ({ ...a, modelo: digitou.current.modelo ? a.modelo : "", km: digitou.current.km ? a.km : "" }));
    if (!valida) { setSascar({ tipo: "ocioso" }); return; }
    let vivo = true;
    setSascar({ tipo: "buscando" });
    const t = setTimeout(async () => {
      try {
        const r = await consultarPlacaSascar(arm.modo, dados, p);
        if (!vivo) return;
        setSascar({ tipo: "ok", r });
        if (r.encontrado) setForm((a) => ({
          ...a,
          modelo: digitou.current.modelo ? a.modelo : [r.marca, r.modelo].filter(Boolean).join(" "),
          km: digitou.current.km || r.km == null ? a.km : String(r.km),
        }));
      } catch (e) { if (vivo) setSascar({ tipo: "erro", msg: (e as Error).message }); }
    }, 400);
    return () => { vivo = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, valida]);

  useEffect(() => {
    if (!veiculo) return;
    const mot = dados.motoristas.find((m) => m.id === veiculo.motorista_id);
    setForm((a) => ({
      ...a, tipo_veiculo_id: a.tipo_veiculo_id || veiculo.tipo_veiculo_id || "",
      filial_id: a.filial_id || (veiculo.filial_id && filiais.some((f) => f.id === veiculo.filial_id) ? veiculo.filial_id : ""),
      motorista_nome: a.motorista_nome || mot?.nome || "", motorista_telefone: a.motorista_telefone || mot?.telefone || "",
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [veiculo?.id]);

  async function gps() {
    setGpsBuscando(true);
    try { const g = await minhaLocalizacao(); set({ lat: String(g.lat), lng: String(g.lng) }); avisar("info", `Localização obtida (precisão ~${g.precisao} m).`); }
    catch (e) { avisar("erro", (e as Error).message); }
    finally { setGpsBuscando(false); }
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const pend = pendenciaAbertura({ ...form, placa: p }, coordenadaValida);
    if (pend) { setErro(pend); return; }
    setErro(""); setEnviando(true);
    try {
      const lat = form.lat ? Number(form.lat.replace(",", ".")) : null, lng = form.lng ? Number(form.lng.replace(",", ".")) : null;
      const c = await abrirChamado({
        veiculo_id: veiculo?.id ?? null, placa: p, filial_id: form.filial_id, motorista_nome: form.motorista_nome.trim(), motorista_telefone: form.motorista_telefone.trim(),
        tipo_veiculo_id: form.tipo_veiculo_id || null, modelo: form.modelo.trim(), km: form.km ? Number(form.km) : null, carga: form.carga as Carga,
        local_descricao: form.local_descricao.trim(), lat, lng, tipo_ocorrencia_id: form.tipo_ocorrencia_id, descricao: form.descricao.trim(),
        atendente_id: form.atendente_id || null, prioridade: form.prioridade,
      }, arquivos);
      avisar("ok", `O.S. #${c.numero} aberta.`);
      aoFechar();
      irPara(`chamados/${c.id}`);
    } catch (x) { setErro((x as Error).message); } finally { setEnviando(false); }
  }

  const atendentes = dados.usuarios.filter((u) => u.atendente && u.ativo && (eu.perfil === "supervisor" || u.id === eu.id));
  return (
    <Modal titulo="Abrir O.S. · chamado SOS" aoFechar={aoFechar} largura={920}
      rodape={<>
        <span className="os-rodape-info">Número automático · {dataHora(new Date().toISOString())} · {eu.nome}</span>
        <span className="espaco" />
        <button type="button" className="btn btn-sec" onClick={aoFechar}>Cancelar</button>
        <button type="submit" form="form-os" className="btn btn-pri" disabled={enviando}>{enviando ? "Abrindo…" : "Abrir O.S."}</button>
      </>}>
      <form id="form-os" className="os" onSubmit={enviar} noValidate>
        <section className="os-bloco">
          <h3>Veículo</h3>
          <div className="os-placa-linha">
            <Campo rotulo="Placa *">
              <input className="os-placa" value={placa} onChange={(e) => setPlaca(e.target.value.toUpperCase())} maxLength={8} placeholder="ABC1D23" autoFocus autoComplete="off" spellCheck={false} />
            </Campo>
            <div className={`os-sascar ${sascar.tipo}`} role="status" aria-live="polite">
              <ResumoSascar estado={sascar} valida={valida} />
            </div>
          </div>
          {abertoNaPlaca && <p className="nota-alerta">Já existe a O.S. <a href={`#/chamados/${abertoNaPlaca.id}`} onClick={aoFechar}>#{abertoNaPlaca.numero}</a> em aberto para esta placa.</p>}
          <div className="os-grade-3">
            <Campo rotulo="Modelo"><input value={form.modelo} onChange={(e) => { digitou.current.modelo = true; set({ modelo: e.target.value }); }} placeholder="Preenchido pela Sascar" /></Campo>
            <Campo rotulo="Quilometragem"><input type="number" min={0} inputMode="numeric" value={form.km} onChange={(e) => { digitou.current.km = true; set({ km: e.target.value }); }} placeholder="Preenchido pela Sascar" /></Campo>
            <Campo rotulo="Tipo de veículo"><select value={form.tipo_veiculo_id} onChange={(e) => set({ tipo_veiculo_id: e.target.value })}>
              <option value="">—</option>{dados.tipos_veiculo.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</select></Campo>
          </div>
          <div className="os-carga" role="radiogroup" aria-label="Carga *">
            <span className="campo-rotulo">Carga *</span>
            {(["carregado", "vazio"] as Carga[]).map((c) => (
              <button type="button" key={c} role="radio" aria-checked={form.carga === c} className={`os-opcao${form.carga === c ? " ativo" : ""}`} onClick={() => set({ carga: c })}>{NOME_CARGA[c]}</button>
            ))}
          </div>
        </section>

        <section className="os-bloco">
          <h3>Filial *</h3>
          <div className="os-filiais" role="radiogroup" aria-label="Filial">
            {filiais.map((f) => {
              const bloqueada = eu.perfil === "filial" && f.id !== eu.filial_id;
              return <button type="button" key={f.id} role="radio" aria-checked={form.filial_id === f.id} disabled={bloqueada}
                className={`os-filial${form.filial_id === f.id ? " ativo" : ""}`} onClick={() => set({ filial_id: f.id })}>
                <strong>{f.nome}</strong><small>{f.uf}</small></button>;
            })}
          </div>
        </section>

        <section className="os-bloco">
          <h3>Ocorrência</h3>
          <div className="os-grade-3">
            <Campo rotulo="Tipo de ocorrência *"><select value={form.tipo_ocorrencia_id} onChange={(e) => set({ tipo_ocorrencia_id: e.target.value })}>
              <option value="">Escolha…</option>{dados.tipos_ocorrencia.filter((t) => t.ativo).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</select></Campo>
            <Campo rotulo="Prioridade"><select value={form.prioridade} onChange={(e) => set({ prioridade: e.target.value as Prioridade })}>
              <option value="baixa">Baixa</option><option value="media">Média</option><option value="alta">Alta</option><option value="urgente">Urgente</option></select></Campo>
            {eu.perfil !== "filial" ? (
              <Campo rotulo="Atendente responsável"><select value={form.atendente_id} onChange={(e) => set({ atendente_id: e.target.value })}>
                <option value="">Definir depois</option>{atendentes.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select></Campo>
            ) : <span />}
          </div>
          <Campo rotulo="Descrição do problema *"><textarea rows={3} value={form.descricao} onChange={(e) => set({ descricao: e.target.value })} /></Campo>
        </section>

        <section className="os-bloco">
          <h3>Motorista e local</h3>
          <div className="os-grade-3">
            <Campo rotulo="Motorista"><input list="os-motoristas" value={form.motorista_nome} onChange={(e) => set({ motorista_nome: e.target.value })} />
              <datalist id="os-motoristas">{dados.motoristas.map((m) => <option key={m.id} value={m.nome} />)}</datalist></Campo>
            <Campo rotulo="Telefone do motorista"><input type="tel" value={form.motorista_telefone} onChange={(e) => set({ motorista_telefone: e.target.value })} placeholder="(00) 00000-0000" /></Campo>
            <Campo rotulo="Local (rodovia, km, cidade)"><input value={form.local_descricao} onChange={(e) => set({ local_descricao: e.target.value })} /></Campo>
          </div>
          <div className="os-gps">
            <Campo rotulo="Latitude"><input inputMode="decimal" value={form.lat} onChange={(e) => set({ lat: e.target.value })} placeholder="-23.5505" /></Campo>
            <Campo rotulo="Longitude"><input inputMode="decimal" value={form.lng} onChange={(e) => set({ lng: e.target.value })} placeholder="-46.6333" /></Campo>
            <button type="button" className="btn btn-sec" onClick={gps} disabled={gpsBuscando}>{gpsBuscando ? "Obtendo…" : "Usar a localização deste aparelho"}</button>
          </div>
        </section>

        <section className="os-bloco">
          <h3>Fotos e documentos</h3>
          <SeletorArquivos arquivos={arquivos} aoMudar={setArquivos} />
        </section>
        {erro && <p className="erro-texto" role="alert">{erro}</p>}
      </form>
    </Modal>
  );
}

function ResumoSascar({ estado, valida }: { estado: Estado; valida: boolean }) {
  if (!valida) return <span className="os-sascar-dica">Digite a placa: o modelo e o KM vêm da Sascar.</span>;
  if (estado.tipo === "buscando") return <span>Consultando a Sascar…</span>;
  if (estado.tipo === "erro") return <span>{estado.msg} Preencha o modelo e o KM.</span>;
  if (estado.tipo !== "ok") return null;
  const r = estado.r;
  const origem = r.fonte === "sascar" ? "Sascar" : "Demonstração (cadastro fictício; no sistema real vem da Sascar)";
  if (!r.encontrado) return <span><strong>{origem}:</strong> placa não encontrada. Preencha o modelo e o KM.</span>;
  return (
    <span>
      <strong>{origem}</strong>
      <span className="os-sascar-dados">{[r.marca, r.modelo].filter(Boolean).join(" ") || "modelo não informado"} · {r.km != null ? fmtKm(r.km) : "KM não informado"}</span>
      {r.km_em && <small>leitura do odômetro em {r.km_em}</small>}
    </span>
  );
}
