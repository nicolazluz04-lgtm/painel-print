// Círculo animado (esfera de partículas) do assistente do painel. Fica pequeno na barra do topo,
// gira sem parar e mostra, um por vez, avisos calculados a partir dos dados (regras do sistema, não um modelo externo).
import { useEffect, useMemo, useRef, useState } from "react";
import { useVisao } from "../lib/visao";
import { formatarDuracao } from "../domain/alertas";
import { formatarPlaca } from "../domain/regras";
import { irPara } from "../lib/rota";

type P3 = { x: number; y: number; z: number };

/** Ponto na esfera a partir de latitude/longitude (radianos). */
const esfera = (lat: number, lon: number): P3 => ({ x: Math.cos(lat) * Math.sin(lon), y: -Math.sin(lat), z: Math.cos(lat) * Math.cos(lon) });

/**
 * Globo de pontos (como no vídeo de referência): meridianos e paralelos feitos de pontinhos, poeira fina,
 * alguns pontos brilhantes com halo e arcos de luz entre eles. Gira sem parar; com "reduzir movimento" fica parado.
 */
export function OrbeIA({ tamanho = 54 }: { tamanho?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const S = tamanho * 1.4;
    cv.width = S * dpr; cv.height = S * dpr;
    ctx.scale(dpr, dpr);
    const k = Math.max(0.6, tamanho / 54);
    // malha: meridianos e paralelos de pontos + poeira aleatória
    const malha: P3[] = [];
    const MER = Math.round(18 * k), PAR = Math.round(11 * k), PASSO = Math.round(30 * k);
    for (let m = 0; m < MER; m++) for (let i = 1; i < PASSO; i++) malha.push(esfera(-Math.PI / 2 + (i / PASSO) * Math.PI, (m / MER) * Math.PI * 2));
    for (let q = 1; q < PAR; q++) { const lat = -Math.PI / 2 + (q / PAR) * Math.PI, n = Math.round(PASSO * 1.6 * Math.cos(lat)); for (let i = 0; i < n; i++) malha.push(esfera(lat, (i / n) * Math.PI * 2)); }
    const poeira: P3[] = Array.from({ length: Math.round(260 * k) }, () => { const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u); return { x: r * Math.cos(t), y: u, z: r * Math.sin(t) }; });
    // pontos brilhantes (hotspots) e arcos entre pares
    const focos = [[0.35, 0.4], [-0.2, 1.3], [0.6, 2.4], [-0.5, 3.4], [0.1, 4.5], [0.45, 5.5]].map(([la, lo]) => ({ p: esfera(la, lo), f: Math.random() * 6 }));
    const arcos: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 3]];
    const parado = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const desenhar = (t: number) => {
      const s = t / 1000;
      const ay = s * 0.42, ax = -0.38; // giro contínuo + inclinação fixa do eixo
      const cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
      const R = tamanho * 0.44, c = S / 2;
      const rot = (p: P3) => { const x = p.x * cy + p.z * sy, z1 = -p.x * sy + p.z * cy; return { x, y: p.y * cx - z1 * sx, z: p.y * sx + z1 * cx }; };
      ctx.clearRect(0, 0, S, S);
      // atmosfera
      const g = ctx.createRadialGradient(c, c, R * 0.3, c, c, R * 1.35);
      g.addColorStop(0, "rgba(40,70,200,0.28)"); g.addColorStop(0.72, "rgba(50,90,255,0.20)"); g.addColorStop(0.86, "rgba(90,140,255,0.16)"); g.addColorStop(1, "rgba(60,90,255,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
      ctx.globalCompositeOperation = "lighter";
      const ponto = (p: P3, raio: number, cor: string) => { ctx.fillStyle = cor; ctx.fillRect(c + p.x * R - raio, c + p.y * R - raio, raio * 2, raio * 2); };
      for (const p0 of malha) { const p = rot(p0); const frente = (p.z + 1) / 2; ponto(p, 0.45 * k + frente * 0.35 * k, `rgba(${150 + frente * 90},${180 + frente * 70},255,${0.12 + frente * 0.75})`); }
      for (const p0 of poeira) { const p = rot(p0); const frente = (p.z + 1) / 2; ponto(p, 0.35 * k, `rgba(170,200,255,${0.06 + frente * 0.35})`); }
      // arcos de luz (só a parte da frente aparece forte) com um brilho que corre pelo arco
      const fr = focos.map((f) => rot(f.p));
      for (const [a, b] of arcos) {
        const A = fr[a], B = fr[b];
        const m = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, z: (A.z + B.z) / 2 }, n = Math.hypot(m.x, m.y, m.z) || 1, alto = 1.32 / n;
        const C = { x: m.x * alto, y: m.y * alto, z: m.z * alto };
        const vis = Math.max(0, (A.z + B.z + C.z) / 3 + 0.25);
        if (vis <= 0) continue;
        ctx.strokeStyle = `rgba(140,190,255,${0.35 * vis})`; ctx.lineWidth = 0.6 * k;
        ctx.beginPath(); ctx.moveTo(c + A.x * R, c + A.y * R); ctx.quadraticCurveTo(c + C.x * R, c + C.y * R, c + B.x * R, c + B.y * R); ctx.stroke();
        const u = (s * 0.35 + a * 0.17) % 1, w = 1 - u;
        const px = w * w * A.x + 2 * w * u * C.x + u * u * B.x, py = w * w * A.y + 2 * w * u * C.y + u * u * B.y;
        ctx.fillStyle = `rgba(220,240,255,${0.9 * vis})`; ctx.beginPath(); ctx.arc(c + px * R, c + py * R, 0.9 * k, 0, Math.PI * 2); ctx.fill();
      }
      for (let i = 0; i < fr.length; i++) {
        const p = fr[i]; if (p.z < -0.1) continue;
        const vis = Math.min(1, p.z + 0.4), pulso = 0.6 + 0.4 * Math.sin(s * 2.4 + focos[i].f);
        const h = ctx.createRadialGradient(c + p.x * R, c + p.y * R, 0, c + p.x * R, c + p.y * R, 5 * k);
        h.addColorStop(0, `rgba(255,255,255,${0.95 * vis})`); h.addColorStop(0.35, `rgba(150,200,255,${0.55 * vis * pulso})`); h.addColorStop(1, "rgba(80,120,255,0)");
        ctx.fillStyle = h; ctx.beginPath(); ctx.arc(c + p.x * R, c + p.y * R, 5 * k, 0, Math.PI * 2); ctx.fill();
      }
      // borda luminosa
      ctx.strokeStyle = "rgba(150,185,255,0.35)"; ctx.lineWidth = 0.8 * k; ctx.beginPath(); ctx.arc(c, c, R * 1.005, 0, Math.PI * 2); ctx.stroke();
      ctx.globalCompositeOperation = "source-over";
      if (!parado) raf = requestAnimationFrame(desenhar);
    };
    raf = requestAnimationFrame(desenhar);
    return () => cancelAnimationFrame(raf);
  }, [tamanho]);

  return <canvas ref={ref} className="orbe-ia" style={{ width: tamanho * 1.4, height: tamanho * 1.4, margin: -tamanho * 0.2 }} aria-hidden />;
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
