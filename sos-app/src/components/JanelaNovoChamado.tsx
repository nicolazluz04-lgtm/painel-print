// Janela "Nova Ordem de Serviço" no formato do painel antigo (Control Tower SOS):
// carregado/vazio em destaque no topo, placa com a lista da frota e consulta à Sascar (modelo, marca e KM travado),
// Matriz de Defeitos, filial automática entre as 14 fixas, motorista, telefone e descrição.
// Local, GPS e fotos ficam em "Mais detalhes". Abre por cima da tela atual.
import { kitSugerido, textoDoChamado } from "../domain/campo";
import { analisarRecorrencia } from "../domain/recorrencia";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Modal, SeletorArquivos } from "./ui";
import { pendenciaAbertura } from "../domain/abertura";
import { carregarMatriz, complementoObrigatorio, GRUPOS_DEFEITO, ocorrenciaDoGrupo, rotuloComplemento, type MatrizDefeitos } from "../domain/defeitos";
import { FILIAIS_PRINT } from "../domain/filiais";
import { normalizarPlaca, placaValida } from "../domain/regras";
import { type Carga, type Chamado, type Desenho, type Prioridade } from "../domain/tipos";
import { desenhoDaTipologia, desenhoDoModelo, TIPOLOGIAS_PRINCIPAIS } from "../domain/tipologia";
import { FiguraVeiculo } from "./VehicleIcon";
import { useSOS } from "../data/store";
import { km as fmtKm } from "../lib/formato";
import { coordenadaValida, minhaLocalizacao } from "../lib/geo";
import { irPara } from "../lib/rota";
import { consultarPlacaSascar, type ConsultaSascar } from "../lib/sascar";

type Estado = { tipo: "ocioso" } | { tipo: "buscando" } | { tipo: "ok"; r: ConsultaSascar } | { tipo: "erro"; msg: string };

function saudacao(d = new Date()) { const h = d.getHours(); return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite"; }

/** Rótulo no estilo do painel antigo: nome do campo + etiqueta (SASCAR, AUTOMÁTICO, TRAVADO…). */
function CampoOS({ rotulo, etiqueta, dica, children, largo }: { rotulo: string; etiqueta?: string; dica?: ReactNode; children: ReactNode; largo?: boolean }) {
  return (
    <label className={`campo os-campo${largo ? " largo" : ""}`}>
      <span className="campo-rotulo">{rotulo}{etiqueta && <span className={`os-etq etq-${etiqueta.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "")}`}>{etiqueta}</span>}</span>
      {children}
      {dica && <small className="campo-dica">{dica}</small>}
    </label>
  );
}

export function JanelaNovoChamado({ aoFechar, placaInicial = "", descricaoInicial = "" }: { aoFechar: () => void; placaInicial?: string; descricaoInicial?: string }) {
  const { dados, eu, arm, abrirChamado, avisar } = useSOS();
  const [placa, setPlaca] = useState(placaInicial);
  const [form, setForm] = useState(() => ({
    filial_id: eu.perfil === "filial" ? eu.filial_id ?? "" : "", carga: "" as Carga | "", modelo: "", marca: "", km: "", tipo_veiculo_id: "",
    motorista_nome: "", motorista_telefone: "", local_descricao: "", lat: "", lng: "",
    tipo_ocorrencia_id: "", descricao: descricaoInicial, atendente_id: "", prioridade: "media" as Prioridade,
    origem_os: "SOS", grupo_defeito: "", sistema_defeito: "", item_defeito: "", falha_defeito: "", complemento_defeito: "",
  }));
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [gpsBuscando, setGpsBuscando] = useState(false);
  const [sascar, setSascar] = useState<Estado>({ tipo: "ocioso" });
  const [kmTravado, setKmTravado] = useState(false);
  const [matriz, setMatriz] = useState<MatrizDefeitos | null>(null);
  const [listaAberta, setListaAberta] = useState(false);
  const digitou = useRef({ modelo: false, marca: false, ocorrencia: false, tipo: false });
  const set = (x: Partial<typeof form>) => setForm((a) => ({ ...a, ...x }));

  useEffect(() => { carregarMatriz().then(setMatriz).catch(() => setErro("Não foi possível carregar a Matriz de Defeitos.")); }, []);

  const p = normalizarPlaca(placa);
  const valida = placaValida(p);
  const veiculo = useMemo(() => dados.veiculos.find((v) => v.placa === p), [dados.veiculos, p]);
  const abertoNaPlaca = dados.chamados.find((c) => c.placa === p && c.etapa !== "encerrado" && c.etapa !== "cancelado");
  const filiais = FILIAIS_PRINT.map((f) => dados.filiais.find((x) => x.id === f.id) ?? f);

  // Lista das placas da frota (como no painel antigo): aparece a partir de 2 caracteres.
  const sugestoes = useMemo(() => {
    const t = normalizarPlaca(placa);
    if (t.length < 2 || (valida && veiculo)) return [];
    return dados.veiculos.filter((v) => v.placa.includes(t)).slice(0, 8);
  }, [placa, valida, veiculo, dados.veiculos]);

  // Placa completa → consulta a Sascar: modelo, marca e KM (o KM fica travado quando vem do odômetro).
  useEffect(() => {
    setForm((a) => ({ ...a, modelo: digitou.current.modelo ? a.modelo : "", marca: digitou.current.marca ? a.marca : "", km: "" }));
    setKmTravado(false);
    digitou.current.tipo = false;
    if (!valida) { setSascar({ tipo: "ocioso" }); return; }
    let vivo = true;
    setSascar({ tipo: "buscando" });
    const t = setTimeout(async () => {
      try {
        const r = await consultarPlacaSascar(arm.modo, dados, p);
        if (!vivo) return;
        setSascar({ tipo: "ok", r });
        if (r.encontrado) {
          setForm((a) => ({
            ...a,
            modelo: digitou.current.modelo ? a.modelo : r.modelo ?? "",
            marca: digitou.current.marca ? a.marca : r.marca ?? "",
            km: r.km == null ? a.km : String(r.km),
          }));
          setKmTravado(r.km != null);
        }
      } catch (e) { if (vivo) setSascar({ tipo: "erro", msg: (e as Error).message }); }
    }, 400);
    return () => { vivo = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, valida]);

  // Cadastro da placa: tipo de veículo, filial (automática) e motorista.
  useEffect(() => {
    if (!veiculo) return;
    const mot = dados.motoristas.find((m) => m.id === veiculo.motorista_id);
    setForm((a) => ({
      ...a,
      filial_id: eu.perfil === "filial" ? a.filial_id : (veiculo.filial_id && filiais.some((f) => f.id === veiculo.filial_id) ? veiculo.filial_id : a.filial_id),
      motorista_nome: a.motorista_nome || mot?.nome || "", motorista_telefone: a.motorista_telefone || mot?.telefone || "",
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [veiculo?.id]);

  // Tipologia automática (figura do card): cadastro da placa → última O.S. da placa → O.S. do painel antigo → modelo.
  const tipoDoDesenho = (d: Desenho | null) => (d ? dados.tipos_veiculo.find((t) => t.desenho === d)?.id ?? "" : "");
  const consulta = sascar.tipo === "ok" ? sascar.r : null;
  const sugestaoTipo = useMemo(() => {
    if (!valida) return null;
    if (veiculo?.tipo_veiculo_id) return { id: veiculo.tipo_veiculo_id, origem: "do cadastro da placa" };
    const ant = dados.chamados.filter((c) => c.placa === p && c.tipo_veiculo_id).sort((a, b) => b.aberto_em.localeCompare(a.aberto_em))[0];
    if (ant) return { id: ant.tipo_veiculo_id!, origem: `da O.S. #${ant.numero} desta placa` };
    const antigo = tipoDoDesenho(desenhoDaTipologia(consulta?.tipologia));
    if (antigo) return { id: antigo, origem: "da O.S. do painel antigo" };
    const peloModelo = tipoDoDesenho(desenhoDoModelo(form.modelo, form.marca));
    if (peloModelo) return { id: peloModelo, origem: `pelo modelo "${form.modelo.trim()}"` };
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valida, p, veiculo?.tipo_veiculo_id, dados.chamados, dados.tipos_veiculo, consulta?.tipologia, form.modelo, form.marca]);
  useEffect(() => {
    if (!digitou.current.tipo) setForm((a) => ({ ...a, tipo_veiculo_id: sugestaoTipo?.id ?? "" }));
  }, [sugestaoTipo?.id]);
  function escolherTipo(id: string) { digitou.current.tipo = true; set({ tipo_veiculo_id: id }); }
  const principais = TIPOLOGIAS_PRINCIPAIS.map((t) => ({ ...t, tv: dados.tipos_veiculo.find((x) => x.desenho === t.desenho) })).filter((t) => t.tv);
  const outros = dados.tipos_veiculo.filter((t) => !principais.some((x) => x.tv!.id === t.id));
  const tipoAuto = !digitou.current.tipo && !!sugestaoTipo && form.tipo_veiculo_id === sugestaoTipo.id;

  // Matriz de Defeitos (mesma lógica do painel antigo).
  const g = matriz && form.grupo_defeito ? matriz.matriz[form.grupo_defeito] : null;
  const sistemas = g ? Object.keys(g.sistemas) : [];
  const sistema = form.sistema_defeito || (sistemas.length === 1 ? sistemas[0] : "");
  const itens = g && sistema ? Object.keys(g.sistemas[sistema] ?? {}) : [];
  const falhas = g && sistema && form.item_defeito ? g.sistemas[sistema]?.[form.item_defeito] ?? [] : [];
  const falha = falhas.find((x) => x[0] === form.falha_defeito);
  const infoGrupo = matriz?.grupos.find((x) => x.sigla === form.grupo_defeito)?.info;

  function escolherGrupo(grupo: string) {
    set({ grupo_defeito: grupo, sistema_defeito: "", item_defeito: "", falha_defeito: "", complemento_defeito: "",
      ...(digitou.current.ocorrencia ? {} : { tipo_ocorrencia_id: grupo ? ocorrenciaDoGrupo(grupo, dados.tipos_ocorrencia) : "" }) });
  }

  async function gps() {
    setGpsBuscando(true);
    try { const r = await minhaLocalizacao(); set({ lat: String(r.lat), lng: String(r.lng) }); avisar("info", `Localização obtida (precisão ~${r.precisao} m).`); }
    catch (e) { avisar("erro", (e as Error).message); }
    finally { setGpsBuscando(false); }
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const pend = pendenciaAbertura({ ...form, placa: p, item_defeito: form.item_defeito, complemento_obrigatorio: !!falha && complementoObrigatorio(falha[1]) }, coordenadaValida);
    if (pend) { setErro(pend); return; }
    setErro(""); setEnviando(true);
    try {
      const lat = form.lat ? Number(form.lat.replace(",", ".")) : null, lng = form.lng ? Number(form.lng.replace(",", ".")) : null;
      const c = await abrirChamado({
        veiculo_id: veiculo?.id ?? null, placa: p, filial_id: form.filial_id, motorista_nome: form.motorista_nome.trim(), motorista_telefone: form.motorista_telefone.trim(),
        tipo_veiculo_id: form.tipo_veiculo_id || null, modelo: form.modelo.trim(), marca: form.marca.trim(), km: form.km ? Number(form.km) : null, carga: form.carga as Carga,
        local_descricao: form.local_descricao.trim(), lat, lng, tipo_ocorrencia_id: form.tipo_ocorrencia_id, descricao: form.descricao.trim(),
        atendente_id: form.atendente_id || null, prioridade: form.prioridade,
        origem_os: form.origem_os, grupo_defeito: form.grupo_defeito, sistema_defeito: sistema, item_defeito: form.item_defeito,
        falha_defeito: form.falha_defeito, complemento_defeito: form.complemento_defeito.trim(), cod_defeito: falha?.[2] ?? "",
      }, arquivos);
      avisar("ok", `O.S. #${c.numero} criada.`);
      aoFechar();
      irPara(`chamados/${c.id}`);
    } catch (x) { setErro((x as Error).message); } finally { setEnviando(false); }
  }

  const atendentes = dados.usuarios.filter((u) => u.atendente && u.ativo && eu.perfil !== "filial");
  const recNova = valida ? analisarRecorrencia(normalizarPlaca(placa), [...dados.chamados, { ...({} as Chamado), id: "_nova", placa: normalizarPlaca(placa), etapa: "aberto", aberto_em: new Date().toISOString(),
    sistema_defeito: form.sistema_defeito, item_defeito: form.item_defeito, tipo_ocorrencia_id: form.tipo_ocorrencia_id }], dados.tipos_ocorrencia, Date.now() + 1000) : null;
  const historico = dados.chamados.filter((x) => x.placa === normalizarPlaca(placa)).sort((a, b) => b.aberto_em.localeCompare(a.aberto_em));
  const kit = kitSugerido(textoDoChamado({ descricao: form.descricao, grupo_defeito: form.grupo_defeito, sistema_defeito: form.sistema_defeito, item_defeito: form.item_defeito, falha_defeito: form.falha_defeito },
    dados.tipos_ocorrencia.find((t) => t.id === form.tipo_ocorrencia_id)?.nome));
  const vemDoCadastro = !!veiculo?.filial_id && form.filial_id === veiculo.filial_id;
  return (
    <Modal nome="Nova Ordem de Serviço" aoFechar={aoFechar} largura={880}
      titulo={<span className="os-cabeca"><small>Nova Ordem de Serviço</small><span>{saudacao()}, {eu.nome.split(" ")[0]}.</span></span>}
      rodape={<>
        {!form.carga ? <span className="os-falta-carga" role="status">Informe se o veículo está CARREGADO ou VAZIO</span>
          : <span className="os-rodape-info">Número da O.S. automático · {eu.nome}</span>}
        <span className="espaco" />
        <button type="button" className="btn btn-sec" onClick={aoFechar}>Cancelar</button>
        <button type="submit" form="form-os" className="btn btn-pri" disabled={enviando || !form.carga}>{enviando ? "Criando…" : "Criar O.S."}</button>
      </>}>
      <form id="form-os" className="os" onSubmit={enviar} noValidate>
        <div className="os-carga-grande" role="radiogroup" aria-label="Carga">
          {(["carregado", "vazio"] as Carga[]).map((c) => (
            <button type="button" key={c} role="radio" aria-checked={form.carga === c} className={`os-carga-${c}${form.carga === c ? " ativo" : ""}`} onClick={() => set({ carga: c })}>
              {c === "carregado" ? "Carregado" : "Vazio"}
            </button>
          ))}
        </div>

        <div className="os-grade-2">
          <div className="os-placa-caixa">
            <CampoOS rotulo="Placa *" etiqueta="SASCAR" dica="Lista das placas da frota">
              <input className="os-placa" value={placa} maxLength={8} placeholder="ABC1D23" autoFocus autoComplete="off" spellCheck={false}
                onChange={(e) => { setPlaca(e.target.value.toUpperCase()); setListaAberta(true); }} onFocus={() => setListaAberta(true)} />
            </CampoOS>
            {listaAberta && sugestoes.length > 0 && (
              <ul className="os-sugestoes" role="listbox" aria-label="Placas da frota">
                {sugestoes.map((v) => (
                  <li key={v.id} role="option" aria-selected={false} onMouseDown={(e) => { e.preventDefault(); setPlaca(v.placa); setListaAberta(false); }}>
                    <span className="mono">{v.placa}</span><small>{v.km != null ? fmtKm(v.km) : "sem km"}</small>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <CampoOS rotulo="KM atual" etiqueta={kmTravado ? "TRAVADO" : "MANUAL"} dica={kmTravado ? "Odômetro da última posição" : "Sem leitura da Sascar: digite o KM"}>
            <input aria-label="Quilometragem" type="number" min={0} inputMode="numeric" readOnly={kmTravado} value={form.km} onChange={(e) => set({ km: e.target.value })} />
          </CampoOS>
        </div>
        <div className={`os-sascar ${sascar.tipo}`} role="status" aria-live="polite"><ResumoSascar estado={sascar} valida={valida} /></div>
        {valida && historico.length > 0 && (
          <div className="os-historico" aria-label="Histórico recente da placa">
            <span className="campo-rotulo">Últimos atendimentos desta placa ({historico.length})</span>
            {recNova && <p className={`os-rec rec-${recNova.nivel}`} role="alert">🔁 <strong>{recNova.retornoDias != null ? "Possível retrabalho" : "Carro recorrente"}</strong> · {recNova.resumo}. {recNova.recomendacao}</p>}
            <ul>{historico.slice(0, 4).map((h) => (
              <li key={h.id}><time>{new Date(h.aberto_em).toLocaleDateString("pt-BR")}</time> <strong>{dados.tipos_ocorrencia.find((t) => t.id === h.tipo_ocorrencia_id)?.nome ?? "—"}</strong> <span>{h.falha_defeito || h.descricao}</span></li>
            ))}</ul>
          </div>
        )}
        {abertoNaPlaca && <p className="nota-alerta">Já existe a O.S. <a href={`#/chamados/${abertoNaPlaca.id}`} onClick={aoFechar}>#{abertoNaPlaca.numero}</a> em aberto para esta placa.</p>}

        <div className="os-tipologia">
          <span className="campo-rotulo">Tipologia do veículo{form.tipo_veiculo_id && <span className={`os-etq ${tipoAuto ? "etq-automatico" : "etq-manual"}`}>{tipoAuto ? "AUTOMÁTICO" : "MANUAL"}</span>}</span>
          <div className="os-tipos" role="radiogroup" aria-label="Tipologia do veículo">
            {principais.map((t) => (
              <button type="button" key={t.desenho} role="radio" aria-checked={form.tipo_veiculo_id === t.tv!.id} className={`os-tipo${form.tipo_veiculo_id === t.tv!.id ? " ativo" : ""}`} onClick={() => escolherTipo(t.tv!.id)}>
                <FiguraVeiculo desenho={t.desenho} largura={96} titulo={t.nome} /><strong>{t.nome}</strong>
              </button>
            ))}
            <select aria-label="Outro tipo de veículo" className={`os-tipo-outro${outros.some((t) => t.id === form.tipo_veiculo_id) ? " ativo" : ""}`}
              value={outros.some((t) => t.id === form.tipo_veiculo_id) ? form.tipo_veiculo_id : ""} onChange={(e) => escolherTipo(e.target.value)}>
              <option value="">Outro tipo…</option>{outros.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
          </div>
          <small className="campo-dica">{tipoAuto ? `Escolhida automaticamente ${sugestaoTipo!.origem} (pode trocar)` : form.tipo_veiculo_id ? "Escolhida por você" : valida ? "Não deu para identificar pela placa: toque na figura certa" : "Vem automática pela placa: cadastro, O.S. anteriores ou modelo"}</small>
        </div>

        <fieldset className="os-defeito">
          <legend>Defeito (Matriz de Defeitos)</legend>
          <div className="os-grade-2">
            <CampoOS rotulo="Origem da O.S."><select value={form.origem_os} onChange={(e) => set({ origem_os: e.target.value })}>
              {(matriz?.origens ?? [{ sigla: "SOS", nome: "Socorro", tipo: "Corretiva" }]).map((o) => <option key={o.sigla} value={o.sigla}>{o.sigla} — {o.nome} ({o.tipo})</option>)}</select></CampoOS>
            <CampoOS rotulo="Grupo *"><select value={form.grupo_defeito} onChange={(e) => escolherGrupo(e.target.value)} disabled={!matriz}>
              <option value="">{matriz ? "Selecione…" : "Carregando…"}</option>
              {matriz && GRUPOS_DEFEITO.map((s) => <option key={s} value={s}>{s} — {matriz.matriz[s].nome}</option>)}</select></CampoOS>
          </div>
          {infoGrupo && <small className="campo-dica">{infoGrupo}</small>}
          {g && sistemas.length > 1 && (
            <CampoOS rotulo="Sistema *"><select value={form.sistema_defeito} onChange={(e) => set({ sistema_defeito: e.target.value, item_defeito: "", falha_defeito: "", complemento_defeito: "" })}>
              <option value="">Selecione…</option>{sistemas.map((s) => <option key={s} value={s}>{s}</option>)}</select></CampoOS>
          )}
          {sistema && (
            <div className="os-grade-2">
              <CampoOS rotulo="Item *"><select value={form.item_defeito} onChange={(e) => set({ item_defeito: e.target.value, falha_defeito: "", complemento_defeito: "" })}>
                <option value="">Selecione…</option>{itens.map((s) => <option key={s} value={s}>{s}</option>)}</select></CampoOS>
              <CampoOS rotulo="Falha *"><select value={form.falha_defeito} disabled={!form.item_defeito} onChange={(e) => set({ falha_defeito: e.target.value, complemento_defeito: "" })}>
                <option value="">{form.item_defeito ? "Selecione…" : "Escolha o item"}</option>{falhas.map((x) => <option key={x[2] + x[0]} value={x[0]}>{x[0]}</option>)}</select></CampoOS>
            </div>
          )}
          {falha && (
            <CampoOS rotulo={rotuloComplemento(falha[1]) + (complementoObrigatorio(falha[1]) ? " *" : "")} dica={<>Código do defeito: <b>{falha[2]}</b></>}>
              <input value={form.complemento_defeito} onChange={(e) => set({ complemento_defeito: e.target.value })} placeholder={rotuloComplemento(falha[1])} />
            </CampoOS>
          )}
        </fieldset>

        <div className="os-grade-2">
          <CampoOS rotulo="Modelo" etiqueta="AUTOMÁTICO"><input value={form.modelo} onChange={(e) => { digitou.current.modelo = true; set({ modelo: e.target.value }); }} /></CampoOS>
          <CampoOS rotulo="Marca" etiqueta="AUTOMÁTICO"><input value={form.marca} onChange={(e) => { digitou.current.marca = true; set({ marca: e.target.value }); }} /></CampoOS>
        </div>

        <div className="os-bloco-filial">
          <span className="campo-rotulo">Filial *<span className="os-etq etq-automatico">AUTOMÁTICO</span></span>
          <div className="os-filiais" role="radiogroup" aria-label="Filial">
            {filiais.map((f) => {
              const bloqueada = eu.perfil === "filial" && f.id !== eu.filial_id;
              return <button type="button" key={f.id} role="radio" aria-checked={form.filial_id === f.id} disabled={bloqueada}
                className={`os-filial${form.filial_id === f.id ? " ativo" : ""}`} onClick={() => set({ filial_id: f.id })}>
                <strong>{f.nome}</strong><small>{f.uf}</small></button>;
            })}
          </div>
          <small className="campo-dica">{vemDoCadastro ? "Veio do cadastro da placa (pode trocar)" : "Vem do cadastro da placa"}</small>
        </div>

        <div className="os-grade-2">
          <CampoOS rotulo="Motorista"><input aria-label="Motorista" list="os-motoristas" value={form.motorista_nome} onChange={(e) => set({ motorista_nome: e.target.value })} />
            <datalist id="os-motoristas">{dados.motoristas.map((m) => <option key={m.id} value={m.nome} />)}</datalist></CampoOS>
          <CampoOS rotulo="Telefone"><input aria-label="Telefone do motorista" type="tel" value={form.motorista_telefone} onChange={(e) => set({ motorista_telefone: e.target.value })} placeholder="(00) 00000-0000" /></CampoOS>
        </div>
        <CampoOS rotulo="Descrição do problema *"><textarea rows={2} value={form.descricao} onChange={(e) => set({ descricao: e.target.value })} /></CampoOS>
        {kit.kits.length > 0 && (
          <div className="os-kit" role="status" aria-label="Kit sugerido">
            <span className="campo-rotulo">Kit sugerido para a viatura <span className="os-etq etq-automatico">AUTOMÁTICO</span> · {kit.kits.join(", ")}</span>
            <ul>{kit.itens.slice(0, 6).map((i) => <li key={i}>{i}</li>)}</ul>
          </div>
        )}

        <div className="os-grade-3">
          <CampoOS rotulo="Tipo de ocorrência *" etiqueta={form.grupo_defeito && !digitou.current.ocorrencia ? "AUTOMÁTICO" : undefined}>
            <select value={form.tipo_ocorrencia_id} onChange={(e) => { digitou.current.ocorrencia = true; set({ tipo_ocorrencia_id: e.target.value }); }}>
              <option value="">Escolha…</option>{dados.tipos_ocorrencia.filter((t) => t.ativo).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</select></CampoOS>
          <CampoOS rotulo="Prioridade"><select value={form.prioridade} onChange={(e) => set({ prioridade: e.target.value as Prioridade })}>
            <option value="baixa">Baixa</option><option value="media">Média</option><option value="alta">Alta</option><option value="urgente">Urgente</option></select></CampoOS>
          {eu.perfil !== "filial" ? (
            <CampoOS rotulo="Atendente responsável"><select value={form.atendente_id} onChange={(e) => set({ atendente_id: e.target.value })}>
              <option value="">Definir depois</option>{atendentes.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select></CampoOS>
          ) : <span />}
        </div>

        <details className="os-mais">
          <summary>Mais detalhes · local, GPS e fotos</summary>
          <CampoOS rotulo="Local (rodovia, km, cidade)"><input value={form.local_descricao} onChange={(e) => set({ local_descricao: e.target.value })} /></CampoOS>
          <div className="os-gps">
            <CampoOS rotulo="Latitude"><input inputMode="decimal" value={form.lat} onChange={(e) => set({ lat: e.target.value })} placeholder="-23.5505" /></CampoOS>
            <CampoOS rotulo="Longitude"><input inputMode="decimal" value={form.lng} onChange={(e) => set({ lng: e.target.value })} placeholder="-46.6333" /></CampoOS>
            <button type="button" className="btn btn-sec" onClick={gps} disabled={gpsBuscando}>{gpsBuscando ? "Obtendo…" : "Usar a localização deste aparelho"}</button>
          </div>
          <SeletorArquivos arquivos={arquivos} aoMudar={setArquivos} />
        </details>
        {erro && <p className="erro-texto" role="alert">{erro}</p>}
      </form>
    </Modal>
  );
}

function ResumoSascar({ estado, valida }: { estado: Estado; valida: boolean }) {
  if (!valida) return <span className="os-sascar-dica">Digite a placa: o modelo, a marca e o KM vêm da Sascar.</span>;
  if (estado.tipo === "buscando") return <span>Consultando a Sascar…</span>;
  if (estado.tipo === "erro") return <span>{estado.msg} Preencha o modelo e o KM.</span>;
  if (estado.tipo !== "ok") return null;
  const r = estado.r;
  const origem = r.fonte === "sascar" ? "Sascar" : "Demonstração (cadastro fictício; no sistema real vem da Sascar)";
  if (!r.encontrado) return <span><strong>{origem}:</strong> placa não encontrada. Preencha o modelo e o KM.</span>;
  return (
    <span>
      <strong>{origem}</strong>
      <span className="os-sascar-dados">{[r.modelo, r.marca].filter(Boolean).join(" | ") || "modelo não informado"} · {r.km != null ? fmtKm(r.km) : "KM não informado"}</span>
      {r.km_em && <small>KM do odômetro da Sascar em {r.km_em}{r.cidade ? ` · ${r.cidade}${r.uf ? `/${r.uf}` : ""}` : ""}</small>}
      {r.modelo_fonte && <small>modelo: {r.modelo_fonte}</small>}
    </span>
  );
}
