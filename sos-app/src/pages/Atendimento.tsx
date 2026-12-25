// ATENDIMENTO: a fila de trabalho. Cards dos veículos em atendimento (mais graves primeiro) e o mapa ao lado.
// O Dashboard ficou só com indicadores; os números de lá abrem esta tela já filtrada.
import { useCallback, useMemo, useState } from "react";
import { CardVeiculo } from "../components/CardVeiculo";
import { MapaOperacional } from "../components/MapaOperacional";
import { PainelMapa } from "../components/PainelMapa";
import { Bolinha, Vazio } from "../components/ui";
import { useSOS } from "../data/store";
import { irPara } from "../lib/rota";
import { aplicarFiltros, COR_SEM_RESPONSAVEL, FILTROS_VAZIOS, ordenarPorGravidade, useFiltros, useVisao, type Filtros } from "../lib/visao";
import { contarOperacao } from "./Dashboard";
import { FaixaEquipe, PainelCompras } from "../components/Equipe";
import { podeAbrirChamado } from "../domain/permissoes";

/** Abre o Atendimento com um filtro (usado pelos números e sugestões do Dashboard). */
export function irParaAtendimento(filtro: Partial<Filtros> = {}) {
  sessionStorage.setItem("filtros-atendimento", JSON.stringify({ ...FILTROS_VAZIOS, ...filtro }));
  irPara("atendimento");
}

export function Atendimento() {
  const { dados, eu, agora } = useSOS();
  const visao = useVisao();
  const { f, mudar, limpar } = useFiltros("atendimento");
  const [sel, setSel] = useState<string | null>(null);
  const aoSelecionar = useCallback((id: string | null) => setSel(id), []);
  const ehFilial = eu.perfil === "filial";

  const base = useMemo(() => aplicarFiltros(visao, { ...f, situacao: "", nivel: "", todos: true }), [visao, f]);
  const k = contarOperacao(base);
  const lista = useMemo(() => aplicarFiltros(visao, f).sort(ordenarPorGravidade), [visao, f]);
  const selecionado = lista.find((v) => v.c.id === sel) ?? null;
  const atendentes = dados.usuarios.filter((u) => u.atendente && u.ativo);
  const filtrosAtivos = [f.filial, f.atendente, f.placa, f.situacao, f.nivel].filter(Boolean).length;
  const estaAtivo = (filtro: Partial<Filtros>) => Object.entries(filtro).every(([kk, vv]) => f[kk as keyof Filtros] === vv);
  const alternar = (filtro: Partial<Filtros>) => mudar({ situacao: "", nivel: "", todos: false, ...(estaAtivo(filtro) ? {} : filtro) });

  const chips: [string, Partial<Filtros>, number][] = [
    ["Em aberto", {}, k.abertos], ["Críticos", { nivel: "critico" }, k.criticos], ["Sem atualização", { nivel: "alerta" }, k.semAtualizacao - k.criticos],
    ["Aguardando", { situacao: "aguardando_atendimento" }, k.aguardando], ["Em atendimento", { situacao: "em_atendimento" }, k.emAtendimento], ["Liberados", { situacao: "liberado" }, k.liberados],
  ];

  return (
    <div className="pagina atendimento pn">
      <div className="pagina-topo pn-cab">
        <h1>Atendimento {ehFilial && <small>· {dados.filiais.find((x) => x.id === eu.filial_id)?.nome}</small>}</h1>
        {podeAbrirChamado(eu, eu.filial_id) && <button type="button" className="btn btn-socorro" onClick={() => window.dispatchEvent(new Event("abrir-os"))}>🚨 Novo socorro rápido</button>}
        <span className="pn-hora">Mais graves primeiro · atualiza sozinho · {agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
      </div>

      <div className="pn-filtros" role="search" aria-label="Filtros do atendimento">
        <div className="pn-chips" role="group" aria-label="Situação">
          {chips.map(([nome, filtro, n]) => {
            const ativo = Object.keys(filtro).length ? estaAtivo(filtro) : !f.situacao && !f.nivel;
            return (
              <button key={nome} className={`seg${ativo ? " ativo" : ""}${nome === "Críticos" && n > 0 ? " seg-critico" : ""}`} aria-pressed={ativo}
                onClick={() => (Object.keys(filtro).length ? alternar(filtro) : mudar({ situacao: "", nivel: "", todos: false }))}>{nome} <b>{Math.max(0, n)}</b></button>
            );
          })}
        </div>
        {!ehFilial && (
          <select aria-label="Filial" value={f.filial} onChange={(e) => mudar({ filial: e.target.value })}>
            <option value="">Todas as filiais</option>{dados.filiais.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        )}
        <input type="search" className="filtro-placa" placeholder="Placa" aria-label="Placa" value={f.placa} onChange={(e) => mudar({ placa: e.target.value.toUpperCase() })} />
        {filtrosAtivos > 0 && <button className="btn btn-link" onClick={limpar}>Limpar filtros ({filtrosAtivos})</button>}
      </div>

      {!ehFilial && <FaixaEquipe atendentes={atendentes} visao={visao} aoAbrir={(id) => irPara(`chamados/${id}`)} />}
      <PainelCompras visao={base} agora={agora} aoAbrir={(id) => irPara(`chamados/${id}`)} />

      <section className="pn-meio" aria-label="Fila de atendimento e mapa">
        <div className="pn-fila">
          <div className="secao-topo"><h2>Fila de atendimento ({lista.length})</h2></div>
          <div className="legenda-atendentes" aria-label="Cores dos atendentes">
            {atendentes.map((u) => (
              <button key={u.id} className={`chip-atendente${f.atendente === u.id ? " ativo" : ""}`} style={{ borderColor: u.cor }} onClick={() => mudar({ atendente: f.atendente === u.id ? "" : u.id })}>
                <Bolinha cor={u.cor} />{u.nome}
              </button>
            ))}
            <button className={`chip-atendente${f.atendente === "_sem" ? " ativo" : ""}`} style={{ borderColor: COR_SEM_RESPONSAVEL, borderStyle: "dashed" }} onClick={() => mudar({ atendente: f.atendente === "_sem" ? "" : "_sem" })}>
              <Bolinha cor={COR_SEM_RESPONSAVEL} />Sem responsável
            </button>
          </div>
          {lista.length ? (
            <div className="grade-cards">{lista.map((v) => <CardVeiculo key={v.c.id} v={v} aoAbrir={(id) => irPara(`chamados/${id}`)} />)}</div>
          ) : <Vazio>Nenhum veículo com estes filtros.</Vazio>}
        </div>
        <aside className="dash-mapa pn-mapa" aria-label="Mapa operacional">
          <div className="secao-topo"><h2>Mapa</h2><a href="#/mapa" className="btn btn-link">Tela cheia →</a></div>
          {lista.some((v) => v.posicao?.fonte === "demo") && <p className="nota-demo">Posições fictícias de demonstração.</p>}
          <div className="dash-mapa-area">
            <MapaOperacional itens={lista.filter((v) => v.situacao !== "encerrado")} selecionado={sel} aoSelecionar={aoSelecionar} altura="100%" />
            {selecionado && <PainelMapa v={selecionado} aoFechar={() => setSel(null)} />}
          </div>
        </aside>
      </section>
    </div>
  );
}
