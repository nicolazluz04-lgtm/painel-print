// Quadro para o motorista assinar com o dedo (celular) ou o mouse. Devolve a assinatura como imagem PNG.
import { useEffect, useRef, useState } from "react";

export function Assinatura({ aoMudar }: { aoMudar: (f: File | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const desenhando = useRef(false);
  const [vazio, setVazio] = useState(true);
  useEffect(() => {
    const c = ref.current!; const r = c.getBoundingClientRect();
    c.width = Math.round(r.width * devicePixelRatio); c.height = Math.round(r.height * devicePixelRatio);
    const g = c.getContext("2d")!; g.scale(devicePixelRatio, devicePixelRatio); g.lineWidth = 2.2; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = "#111";
  }, []);
  const ponto = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  function inicio(e: React.PointerEvent) { e.preventDefault(); ref.current!.setPointerCapture(e.pointerId); desenhando.current = true; const g = ref.current!.getContext("2d")!; const [x, y] = ponto(e); g.beginPath(); g.moveTo(x, y); }
  function move(e: React.PointerEvent) { if (!desenhando.current) return; const g = ref.current!.getContext("2d")!; const [x, y] = ponto(e); g.lineTo(x, y); g.stroke(); if (vazio) setVazio(false); }
  function fim() {
    if (!desenhando.current) return; desenhando.current = false;
    if (vazio) return;
    ref.current!.toBlob((b) => b && aoMudar(new File([b], "assinatura-motorista.png", { type: "image/png" })), "image/png");
  }
  function limpar() { const c = ref.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); setVazio(true); aoMudar(null); }
  return (
    <div className="assinatura">
      <canvas ref={ref} aria-label="Quadro de assinatura do motorista" onPointerDown={inicio} onPointerMove={move} onPointerUp={fim} onPointerLeave={fim} />
      <div className="assinatura-rodape"><span>{vazio ? "Motorista assina aqui com o dedo" : "✓ Assinado"}</span><button type="button" className="btn btn-link" onClick={limpar}>Limpar</button></div>
    </div>
  );
}
