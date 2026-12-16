// Mapa operacional (item 5): Leaflet + mapa de ruas (Esri por padrão, configurável).
// Marcador na cor do atendente, com a placa; o alerta aparece como selo separado no marcador.
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import { corTexto } from "../lib/formato";
import type { ChamadoVisao } from "../lib/visao";

// Mapa de ruas da Esri (sem chave de API). Para usar outro (Mapbox, Google, OSM), defina MAPA_URL e
// MAPA_ATRIBUICAO em config.js.
const MAPA_PADRAO = {
  url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
  atribuicao: "Mapa &copy; Esri, HERE, Garmin, &copy; OpenStreetMap",
};
const BRASIL: L.LatLngBoundsExpression = [[-33.7, -73.9], [5.3, -34.8]];

export function MapaOperacional({ itens, selecionado, aoSelecionar, altura = 420 }:
  { itens: ChamadoVisao[]; selecionado: string | null; aoSelecionar: (id: string | null) => void; altura?: number | string }) {
  const div = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const camada = useRef<L.LayerGroup | null>(null);
  const enquadrado = useRef("");
  const mexeu = useRef(false);

  useEffect(() => {
    if (!div.current || mapa.current) return;
    const m = L.map(div.current, { zoomControl: true, attributionControl: true, minZoom: 3 }).fitBounds(BRASIL);
    const cfg = window.SOS_CONFIG ?? {};
    L.tileLayer(cfg.MAPA_URL || MAPA_PADRAO.url, { maxZoom: 19, attribution: cfg.MAPA_ATRIBUICAO || MAPA_PADRAO.atribuicao }).addTo(m);
    // Afastado (zoom < 8), os marcadores ficam compactos para não se sobreporem; a placa aparece ao aproximar.
    const zoomClasse = () => div.current?.classList.toggle("zoom-baixo", m.getZoom() < 8);
    m.on("zoomend", zoomClasse);
    zoomClasse();
    camada.current = L.layerGroup().addTo(m);
    m.on("click", () => aoSelecionar(null));
    m.on("dragstart zoomstart", (e) => { if ((e as unknown as { originalEvent?: Event }).originalEvent) mexeu.current = true; });
    mapa.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize({ animate: false }));
    ro.observe(div.current);
    return () => { ro.disconnect(); m.stop(); m.off(); m.remove(); mapa.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = mapa.current, g = camada.current;
    if (!m || !g) return;
    g.clearLayers();
    const pontos: L.LatLngExpression[] = [];
    for (const v of itens) {
      if (!v.posicao) continue;
      const sel = v.c.id === selecionado;
      const alerta = v.mon.emEsperaJustificada ? "espera" : v.mon.nivel;
      const html = `<div class="marcador${sel ? " sel" : ""}" style="--cor:${v.cor};--txt:${corTexto(v.cor)}">
        <span class="mk-placa">${v.c.placa}</span><span class="mk-alerta nivel-${alerta}" title="${alerta}"></span></div>`;
      const icon = L.divIcon({ html, className: "marcador-wrap", iconSize: [0, 0] });
      const mk = L.marker([v.posicao.lat, v.posicao.lng], { icon, title: `${v.c.placa} — ${v.atendente?.nome ?? "sem responsável"}`, zIndexOffset: sel ? 1000 : alerta === "critico" ? 500 : 0, keyboard: true });
      mk.on("click", (e) => { L.DomEvent.stopPropagation(e); aoSelecionar(v.c.id); });
      mk.addTo(g);
      pontos.push([v.posicao.lat, v.posicao.lng]);
    }
    // Enquadra quando o conjunto de veículos muda (filtros), a menos que a pessoa tenha mexido no mapa.
    const chave = itens.map((v) => v.c.id).sort().join(",");
    if (chave !== enquadrado.current && !mexeu.current) {
      enquadrado.current = chave;
      // sem animação: evita erro do Leaflet se a tela for trocada no meio do movimento
      if (pontos.length) m.fitBounds(L.latLngBounds(pontos).pad(0.15), { maxZoom: 11, animate: false });
      else m.fitBounds(BRASIL, { animate: false });
    }
  }, [itens, selecionado, aoSelecionar]);

  return (
    <div className="mapa-caixa" style={{ height: altura }}>
      <div ref={div} className="mapa" />
      <button className="btn-mapa-enquadrar" onClick={() => { mexeu.current = false; enquadrado.current = ""; aoSelecionar(selecionado);
        const pts = itens.filter((v) => v.posicao).map((v) => [v.posicao!.lat, v.posicao!.lng] as L.LatLngTuple);
        if (mapa.current) { if (pts.length) mapa.current.fitBounds(L.latLngBounds(pts).pad(0.15), { maxZoom: 11 }); else mapa.current.fitBounds(BRASIL); } }}>
        ⤢ Enquadrar
      </button>
    </div>
  );
}
