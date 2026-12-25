// Canal interno do painel: as abas abertas no mesmo navegador se anunciam umas às outras (presença)
// e o selo "Ao vivo" mostra quantas estão conectadas e quando chegou a última sincronização.
// Os dados em si já sincronizam pelo armazenamento (Supabase Realtime ou o canal do modo demonstração).
import { useEffect, useState } from "react";

const ID_ABA = Math.random().toString(36).slice(2);
const canal = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("gestao-sos-presenca") : null;
const vistas = new Map<string, number>();
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

if (canal) {
  canal.onmessage = (e: MessageEvent<{ id: string; tipo: "oi" | "tchau" }>) => {
    if (!e.data?.id || e.data.id === ID_ABA) return;
    if (e.data.tipo === "tchau") vistas.delete(e.data.id);
    else { const nova = !vistas.has(e.data.id); vistas.set(e.data.id, Date.now()); if (nova) canal.postMessage({ id: ID_ABA, tipo: "oi" }); }
    avisar();
  };
  const oi = () => canal.postMessage({ id: ID_ABA, tipo: "oi" });
  oi();
  setInterval(() => { oi(); const lim = Date.now() - 12_000; for (const [k, t] of vistas) if (t < lim) vistas.delete(k); avisar(); }, 5_000);
  addEventListener("pagehide", () => canal.postMessage({ id: ID_ABA, tipo: "tchau" }));
}

/** Quantas abas do painel estão abertas neste navegador (contando esta). */
export function useAbasConectadas() {
  const [n, setN] = useState(() => vistas.size + 1);
  useEffect(() => { const f = () => setN(vistas.size + 1); ouvintes.add(f); f(); return () => { ouvintes.delete(f); }; }, []);
  return n;
}
