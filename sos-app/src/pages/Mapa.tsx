import { useCallback, useMemo, useState } from "react";
import { BarraFiltros } from "../components/BarraFiltros";
import { MapaOperacional } from "../components/MapaOperacional";
import { PainelMapa } from "../components/PainelMapa";
import { Bolinha } from "../components/ui";
import { NIVEIS } from "../domain/alertas";
import { useSOS } from "../data/store";
import { aplicarFiltros, ordenarPorGravidade, useFiltros, useVisao } from "../lib/visao";
import { formatarPlaca } from "../domain/regras";

export function Mapa() {
  const { dados, arm } = useSOS();
  const visao = useVisao();
  const { f, mudar, limpar } = useFiltros("mapa");
  const [sel, setSel] = useState<string | null>(null);
  const lista = useMemo(() => aplicarFiltros(visao, f).sort(ordenarPorGravidade), [visao, f]);
  const comPos = lista.filter((v) => v.posicao);
  const semPos = lista.filter((v) => !v.posicao);
  const selecionado = lista.find((v) => v.c.id === sel) ?? null;
  const aoSelecionar = useCallback((id: string | null) => setSel(id), []);
  const temDemo = comPos.some((v) => v.posicao!.fonte === "demo");

  return (
    <div className="pagina pagina-mapa">
      <div className="pagina-topo"><h1>Mapa operacional</h1>
        <span className="sub">{comPos.length} veículo(s) no mapa{semPos.length ? ` · ${semPos.length} sem posição` : ""}</span></div>
      <BarraFiltros f={f} mudar={mudar} limpar={limpar} campos={["atendente", "filial", "situacao", "tipo", "nivel", "placa"]} />
      {temDemo && <p className="nota-demo">⚠ As posições marcadas como "FICTÍCIA (demonstração)" não são localizações reais.</p>}
      {!dados.config.gps_ativo && arm.modo === "supabase" && (
        <p className="nota-info">Rastreadores GPS ainda não integrados: o mapa usa o local informado na abertura e a localização enviada pelo celular da equipe SOS.</p>
      )}
      <div className="mapa-layout">
        <div className="mapa-area">
          <MapaOperacional itens={comPos} selecionado={sel} aoSelecionar={aoSelecionar} altura="100%" />
          {selecionado && <PainelMapa v={selecionado} aoFechar={() => setSel(null)} />}
          <div className="mapa-legenda">
            <strong>Alerta</strong>
            {NIVEIS.filter((n) => n.id !== "liberado").map((n) => <span key={n.id}><span className={`mk-alerta nivel-${n.id}`} /> {n.nome}</span>)}
            <span><span className="mk-alerta nivel-espera" /> Espera justificada</span>
            <span><span className="mk-alerta nivel-liberado" /> Liberado</span>
          </div>
        </div>
        <aside className="mapa-lista" aria-label="Veículos">
          {lista.map((v) => (
            <button key={v.c.id} className={`mapa-item${sel === v.c.id ? " sel" : ""}`} style={{ borderLeftColor: v.cor }} onClick={() => setSel(v.c.id)} disabled={!v.posicao}>
              <span className="cv-placa">{formatarPlaca(v.c.placa)}</span>
              <span className={`mk-alerta nivel-${v.mon.emEsperaJustificada ? "espera" : v.mon.nivel}`} />
              <small><Bolinha cor={v.cor} tamanho={8} /> {v.atendente?.nome ?? "Sem responsável"}{!v.posicao && " · sem posição"}</small>
            </button>
          ))}
        </aside>
      </div>
    </div>
  );
}
