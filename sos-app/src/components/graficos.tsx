// Gráficos do dashboard em SVG puro (sem biblioteca): medidor, rosca, barras, colunas e área.
// Regras: marcas finas com pontas arredondadas, grade discreta, rótulos diretos e dica ao passar o mouse;
// texto sempre nas cores de texto (a cor fica só na marca).
import { useState, type ReactNode } from "react";

/** Ordem fixa das cores categóricas (validada para daltonismo); nunca ciclar. */
// Passos para fundo escuro (validados contra o painel #0c1a2e: daltonismo, visão normal e contraste).
export const CORES_CATEGORICAS = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23"];
const VERDE = "#25D647";
const TRILHO = "rgba(37,214,71,.14)";

function Dica({ x, y, children }: { x: number | string; y: number; children: ReactNode }) {
  return <div className="graf-dica" style={{ left: x, top: y }} role="tooltip">{children}</div>;
}

/** Medidor em meio arco: valor 0..1. Trilho no tom claro da mesma rampa. */
export function Medidor({ valor, tom = "bom", rotulo }: { valor: number; tom?: "bom" | "medio" | "ruim"; rotulo: string }) {
  const v = Math.max(0, Math.min(1, valor));
  const r = 34, cx = 50, cy = 49, comp = Math.PI * r;
  const cor = tom === "ruim" ? "#ff4d4f" : tom === "medio" ? "#f5a524" : VERDE;
  const trilho = tom === "ruim" ? "rgba(255,77,79,.16)" : tom === "medio" ? "rgba(245,165,36,.16)" : TRILHO;
  const arco = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
  return (
    <svg className="graf-medidor" viewBox="0 0 100 54" role="img" aria-label={`${rotulo}: ${Math.round(v * 100)}%`}>
      {Array.from({ length: 21 }, (_, k) => {
        const an = Math.PI + (k / 20) * Math.PI, r1 = r + 8, r2 = r + (k % 5 === 0 ? 12 : 10);
        return <line key={k} x1={cx + r1 * Math.cos(an)} y1={cy + r1 * Math.sin(an)} x2={cx + r2 * Math.cos(an)} y2={cy + r2 * Math.sin(an)} stroke={k / 20 <= v ? cor : "rgba(148,163,184,.35)"} strokeWidth={k % 5 === 0 ? 1.2 : 0.7} />;
      })}
      <path d={arco} fill="none" stroke={trilho} strokeWidth={7} strokeLinecap="round" />
      <path d={arco} fill="none" stroke={cor} strokeWidth={7} strokeLinecap="round" strokeDasharray={`${v * comp} ${comp}`} style={{ filter: `drop-shadow(0 0 3px ${cor})` }} />
      <circle cx={cx + r * Math.cos(Math.PI + v * Math.PI)} cy={cy + r * Math.sin(Math.PI + v * Math.PI)} r={4.2} fill="#fff" style={{ filter: `drop-shadow(0 0 4px ${cor})` }} />
    </svg>
  );
}

/** Rosca (part-to-whole) com legenda que traz nome, valor e % — a cor nunca é a única pista. */
export function Rosca({ fatias, centro, rotuloCentro, formato = String }: { fatias: { id: string; nome: string; valor: number }[]; centro: string; rotuloCentro: string; formato?: (n: number) => string }) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const total = fatias.reduce((s, f) => s + f.valor, 0) || 1;
  const R = 46, r = 30, c = 60;
  let ang = -Math.PI / 2;
  const segs = fatias.map((f, i) => {
    const a0 = ang, a1 = ang + (f.valor / total) * Math.PI * 2 - (fatias.length > 1 ? 0.025 : 0); // 2px de folga entre fatias
    ang += (f.valor / total) * Math.PI * 2;
    const p = (a: number, rr: number) => `${c + rr * Math.cos(a)} ${c + rr * Math.sin(a)}`;
    const grande = a1 - a0 > Math.PI ? 1 : 0;
    const d = fatias.length === 1 ? `M ${c} ${c - R} A ${R} ${R} 0 1 1 ${c - 0.01} ${c - R} L ${c - 0.01} ${c - r} A ${r} ${r} 0 1 0 ${c} ${c - r} Z`
      : `M ${p(a0, R)} A ${R} ${R} 0 ${grande} 1 ${p(a1, R)} L ${p(a1, r)} A ${r} ${r} 0 ${grande} 0 ${p(a0, r)} Z`;
    return { d, cor: CORES_CATEGORICAS[i % CORES_CATEGORICAS.length], f, i };
  });
  const sel = ativo != null ? fatias[ativo] : null;
  return (
    <div className="graf-rosca">
      <svg viewBox="0 0 120 120" role="img" aria-label={fatias.map((f) => `${f.nome}: ${formato(f.valor)}`).join(", ")} onMouseLeave={() => setAtivo(null)}>
        {segs.map((s) => (
          <path key={s.f.id} d={s.d} fill={s.cor} opacity={ativo == null || ativo === s.i ? 1 : 0.3} onMouseEnter={() => setAtivo(s.i)}
            style={{ transition: "opacity .15s, filter .15s", filter: ativo === s.i ? `drop-shadow(0 0 6px ${s.cor})` : `drop-shadow(0 0 2px ${s.cor}88)` }} />
        ))}
        <circle cx={c} cy={c} r={r - 5} fill="none" stroke="rgba(51,140,237,.35)" strokeWidth={0.6} strokeDasharray="1.5 2.5" className="graf-anel-gira" />
        <text x={c} y={c - 2} textAnchor="middle" className="graf-centro-valor">{sel ? formato(sel.valor) : centro}</text>
        <text x={c} y={c + 11} textAnchor="middle" className="graf-centro-rotulo">{sel ? `${Math.round((sel.valor / total) * 100)}%` : rotuloCentro}</text>
      </svg>
      <ul className="graf-legenda">
        {segs.map((s) => (
          <li key={s.f.id} className={ativo === s.i ? "ativo" : ""} onMouseEnter={() => setAtivo(s.i)} onMouseLeave={() => setAtivo(null)}>
            <span className="graf-amostra" style={{ background: s.cor }} />
            <span className="graf-leg-nome">{s.f.nome}</span>
            <span className="graf-leg-valor">{formato(s.f.valor)}</span>
            <span className="graf-leg-pct">{Math.round((s.f.valor / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Barras horizontais ordenadas (uma cor; destaque opcional para itens marcados). */
export function BarrasH({ itens, formato, max, mono }: {
  itens: { id: string; nome: string; valor: number; extra?: string; destaque?: boolean; ponto?: string }[]; formato: (n: number) => string; max?: number; mono?: boolean;
}) {
  const [ativo, setAtivo] = useState<string | null>(null);
  const topo = max ?? Math.max(1, ...itens.map((x) => x.valor));
  if (!itens.length) return <p className="sub">Sem dados no período.</p>;
  return (
    <ul className="graf-barras">
      {itens.map((x) => (
        <li key={x.id} className={ativo === x.id ? "ativo" : ""} onMouseEnter={() => setAtivo(x.id)} onMouseLeave={() => setAtivo(null)} title={`${x.nome}: ${formato(x.valor)}${x.extra ? ` · ${x.extra}` : ""}`}>
          <span className={`graf-b-nome${mono ? " mono" : ""}`}>{x.ponto && <span className="graf-ponto" style={{ background: x.ponto }} />}{x.nome}</span>
          <span className="graf-b-trilho"><span className={`graf-b-barra${x.destaque ? " destaque" : ""}`} style={{ width: `${Math.max(1.5, (x.valor / topo) * 100)}%` }} /></span>
          <span className="graf-b-valor">{formato(x.valor)}</span>
          {x.extra && <span className="graf-b-extra">{x.extra}</span>}
        </li>
      ))}
    </ul>
  );
}

const ALT = 150, ESQ = 30, BASE = ALT - 18;

function eixoY(max: number, formato: (n: number) => string) {
  const passos = [0, 0.5, 1].map((t) => ({ y: BASE - t * (BASE - 10), v: t * max }));
  return passos.map((p) => (
    <g key={p.y}>
      <line x1={ESQ} x2="100%" y1={p.y} y2={p.y} className="graf-grade" />
      <text x={ESQ - 4} y={p.y + 3} textAnchor="end" className="graf-eixo">{formato(p.v)}</text>
    </g>
  ));
}

/** Colunas verticais por dia, com dica ao passar o mouse. */
export function Colunas({ pontos, nome }: { pontos: { rotulo: string; valor: number }[]; nome: string }) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const max = Math.max(2, ...pontos.map((p) => p.valor));
  const teto = Math.ceil(max / 2) * 2;
  const larg = 600, util = larg - ESQ - 4, passo = util / pontos.length, w = Math.max(2, passo - 2);
  const marcas = pontos.length > 31 ? 7 : pontos.length > 10 ? 5 : 1;
  return (
    <div className="graf-caixa" onMouseLeave={() => setAtivo(null)}>
      <svg viewBox={`0 0 ${larg} ${ALT}`} preserveAspectRatio="none" className="graf-svg" role="img" aria-label={`${nome} por dia`}>
        <defs><linearGradient id="grad-col" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#25D647" /><stop offset="1" stopColor="#0f7a2a" /></linearGradient></defs>
        {eixoY(teto, (n) => String(Math.round(n)))}
        {pontos.map((p, i) => {
          const h = (p.valor / teto) * (BASE - 10), x = ESQ + i * passo + 1;
          return (
            <g key={i} onMouseEnter={() => setAtivo(i)}>
              <rect x={ESQ + i * passo} y={0} width={passo} height={BASE} fill="transparent" />
              {p.valor > 0 && <path d={`M ${x} ${BASE} V ${BASE - h + Math.min(3, h)} Q ${x} ${BASE - h} ${x + Math.min(3, w / 2)} ${BASE - h} H ${x + w - Math.min(3, w / 2)} Q ${x + w} ${BASE - h} ${x + w} ${BASE - h + Math.min(3, h)} V ${BASE} Z`} fill={ativo === i ? "#7dffa0" : "url(#grad-col)"} />}
              {i % marcas === 0 && <text x={x + w / 2} y={ALT - 4} textAnchor="middle" className="graf-eixo">{p.rotulo}</text>}
            </g>
          );
        })}
      </svg>
      {ativo != null && <Dica x={`${((ESQ + ativo * passo + passo / 2) / larg) * 100}%` } y={8}><strong>{pontos[ativo].rotulo}</strong><br />{pontos[ativo].valor} {pontos[ativo].valor === 1 ? nome.replace(/s$/, "") : nome}</Dica>}
    </div>
  );
}

/** Área com linha de 2px e mira vertical; valores 0..1 mostrados em %. */
export function Area({ pontos, nome, min = 0 }: { pontos: { rotulo: string; valor: number }[]; nome: string; min?: number }) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const larg = 600, util = larg - ESQ - 6;
  const lo = Math.min(min, ...pontos.map((p) => p.valor));
  const x = (i: number) => ESQ + (pontos.length === 1 ? util / 2 : (i / (pontos.length - 1)) * util);
  const y = (v: number) => BASE - ((v - lo) / (1 - lo || 1)) * (BASE - 10);
  const linha = pontos.map((p, i) => `${i ? "L" : "M"} ${x(i)} ${y(p.valor)}`).join(" ");
  const pct = (v: number) => `${(v * 100).toFixed(v >= 0.995 ? 0 : 1).replace(".", ",")}%`;
  const marcas = pontos.length > 31 ? 7 : pontos.length > 10 ? 5 : 1;
  return (
    <div className="graf-caixa" onMouseLeave={() => setAtivo(null)}
      onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * larg; setAtivo(Math.max(0, Math.min(pontos.length - 1, Math.round(((px - ESQ) / util) * (pontos.length - 1))))); }}>
      <svg viewBox={`0 0 ${larg} ${ALT}`} preserveAspectRatio="none" className="graf-svg" role="img" aria-label={`${nome} por dia`}>
        {[0, 0.5, 1].map((t) => { const v = lo + t * (1 - lo); return (
          <g key={t}><line x1={ESQ} x2={larg} y1={y(v)} y2={y(v)} className="graf-grade" /><text x={ESQ - 4} y={y(v) + 3} textAnchor="end" className="graf-eixo">{pct(v)}</text></g>); })}
        <path d={`${linha} L ${x(pontos.length - 1)} ${BASE} L ${x(0)} ${BASE} Z`} fill="url(#grad-disp)" />
        <defs><linearGradient id="grad-disp" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={VERDE} stopOpacity=".35" /><stop offset="1" stopColor={VERDE} stopOpacity=".02" /></linearGradient></defs>
        <path d={linha} fill="none" stroke={VERDE} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" className="graf-neon" />
        {pontos.map((p, i) => i % marcas === 0 && <text key={i} x={x(i)} y={ALT - 4} textAnchor="middle" className="graf-eixo">{p.rotulo}</text>)}
        {ativo != null && <line x1={x(ativo)} x2={x(ativo)} y1={10} y2={BASE} stroke="#7dffa0" strokeWidth={1} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
      </svg>
      {ativo != null && (
        <>
          <span className="graf-ponto-area" style={{ left: `${(x(ativo) / larg) * 100}%`, top: `${(y(pontos[ativo].valor) / ALT) * 100}%` }} />
          <Dica x={`${(x(ativo) / larg) * 100}%` } y={8}><strong>{pontos[ativo].rotulo}</strong><br />{nome}: {pct(pontos[ativo].valor)}</Dica>
        </>
      )}
    </div>
  );
}
