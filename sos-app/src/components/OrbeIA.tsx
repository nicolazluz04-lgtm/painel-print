// Círculo animado (esfera de partículas) do assistente do painel. Fica pequeno na barra do topo,
// gira sem parar e mostra, um por vez, avisos calculados a partir dos dados (regras do sistema, não um modelo externo).
import { useEffect, useMemo, useRef, useState } from "react";
import { useVisao } from "../lib/visao";
import { formatarDuracao } from "../domain/alertas";
import { formatarPlaca } from "../domain/regras";
import { irPara } from "../lib/rota";

const N = 520;

export function OrbeIA({ tamanho = 46 }: { tamanho?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const S = tamanho * 1.5; // área maior que o círculo para o brilho
    cv.width = S * dpr; cv.height = S * dpr;
    ctx.scale(dpr, dpr);
    // pontos distribuídos na esfera (espiral de Fibonacci) com um leve deslocamento de raio
    const pts = Array.from({ length: N }, (_, i) => {
      const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * 2.399963;
      return { x: Math.cos(th) * r, y, z: Math.sin(th) * r, j: 0.86 + Math.random() * 0.18, f: Math.random() * Math.PI * 2 };
    });
    const parado = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const desenhar = (t: number) => {
      const s = t / 1000;
      const ay = s * 0.55, ax = Math.sin(s * 0.3) * 0.5;
      const cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
      const R = tamanho * 0.42, c = S / 2;
      ctx.clearRect(0, 0, S, S);
      const g = ctx.createRadialGradient(c, c, R * 0.2, c, c, R * 1.45);
      g.addColorStop(0, "rgba(40,120,255,0.30)"); g.addColorStop(0.65, "rgba(30,110,255,0.16)"); g.addColorStop(1, "rgba(20,80,255,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
      ctx.globalCompositeOperation = "lighter";
      for (const p of pts) {
        const resp = p.j + Math.sin(s * 1.6 + p.f) * 0.035; // "respiração" das partículas
        let x = p.x * cy + p.z * sy, z = -p.x * sy + p.z * cy, y = p.y;
        const y2 = y * cx - z * sx; z = y * sx + z * cx; y = y2;
        x *= resp; y *= resp; z *= resp;
        const borda = 1 - Math.abs(z); // partículas na borda brilham mais (anel luminoso)
        const a = 0.32 + borda * borda * 0.8 + (z > 0 ? 0.12 : 0);
        const rr = (0.6 + borda * 1.0) * (tamanho / 46);
        ctx.fillStyle = `rgba(${120 + borda * 100},${190 + borda * 50},255,${Math.min(1, a)})`;
        ctx.beginPath(); ctx.arc(c + x * R, c + y * R, rr, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
      if (!parado) raf = requestAnimationFrame(desenhar);
    };
    raf = requestAnimationFrame(desenhar);
    return () => cancelAnimationFrame(raf);
  }, [tamanho]);

  return <canvas ref={ref} className="orbe-ia" style={{ width: tamanho * 1.5, height: tamanho * 1.5, margin: -tamanho * 0.25 }} aria-hidden />;
}

/** Orbe + avisos que se alternam: o que mais pede atenção agora. */
export function AssistenteIA() {
  const visao = useVisao();
  const avisos = useMemo(() => {
    const ativos = visao.filter((v) => v.situacao !== "liberado" && v.situacao !== "encerrado" && v.situacao !== "cancelado");
    const crit = ativos.filter((v) => v.mon.nivel === "critico").sort((a, b) => b.mon.minutosSemAtualizacao - a.mon.minutosSemAtualizacao);
    const semResp = ativos.filter((v) => !v.c.atendente_id);
    const l: { texto: string; ir?: string }[] = [];
    if (crit[0]) l.push({ texto: `${formatarPlaca(crit[0].c.placa)} está há ${formatarDuracao(crit[0].mon.minutosSemAtualizacao)} sem atualização`, ir: `chamados/${crit[0].c.id}` });
    if (crit.length > 1) l.push({ texto: `${crit.length} chamados em nível crítico` });
    if (semResp.length) l.push({ texto: `${semResp.length} chamado(s) sem responsável`, ir: `chamados/${semResp[0].c.id}` });
    l.push({ texto: `Monitorando ${ativos.length} veículo(s) em atendimento` });
    return l;
  }, [visao]);
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((x) => x + 1), 5000); return () => clearInterval(t); }, []);
  const a = avisos[i % avisos.length];
  return (
    <button type="button" className="assistente-ia" onClick={() => a?.ir && irPara(a.ir)} title="Assistente SOS: avisos automáticos calculados pelas regras do sistema">
      <OrbeIA />
      <span className="assistente-txt">
        <small>Assistente SOS · ao vivo</small>
        <span key={i} className="assistente-aviso">{a?.texto}</span>
      </span>
    </button>
  );
}
