// Gráficos do dashboard em SVG puro (sem biblioteca): barras, linha com média e barra de etapas.
// Regras: sem animação, sem gradiente, grade discreta, rótulos diretos e dica ao passar o mouse;
// texto sempre nas cores de texto (a cor fica só na marca).
import { useState, type ReactNode } from "react";

/** Ordem fixa das cores categóricas (no máximo 5); vermelho e amarelo ficam só para alerta. */
export const CORES_CATEGORICAS = ["#1B7A3A", "#2563EB", "#7C3AED", "#0891B2", "#64748B"];

function Dica({ x, y, children }: { x: number | string; y: number; children: ReactNode }) {
  return <div className="graf-dica" style={{ left: x, top: y }} role="tooltip">{children}</div>;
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

const ALT = 170, ESQ = 30, BASE = ALT - 18, LARG = 600;

/** Valor de cada dia (linha fina cinza) com a média móvel de 7 dias por cima (linha verde). */
export function LinhaMedia({ pontos, nome }: { pontos: { rotulo: string; valor: number; media: number }[]; nome: string }) {
  const [ativo, setAtivo] = useState<number | null>(null);
  if (!pontos.length) return <p className="sub">Sem dados no período.</p>;
  const teto = Math.max(2, Math.ceil(Math.max(...pontos.map((p) => p.valor)) / 2) * 2);
  const util = LARG - ESQ - 6;
  const x = (i: number) => ESQ + (pontos.length === 1 ? util / 2 : (i / (pontos.length - 1)) * util);
  const y = (v: number) => BASE - (v / teto) * (BASE - 10);
  const caminho = (k: "valor" | "media") => pontos.map((p, i) => `${i ? "L" : "M"} ${x(i).toFixed(1)} ${y(p[k]).toFixed(1)}`).join(" ");
  const marcas = pontos.length > 31 ? 15 : pontos.length > 10 ? 5 : 1;
  const um = (n: number) => `${n.toFixed(1).replace(".", ",").replace(",0", "")}`;
  return (
    <div className="graf-linha">
      <div className="graf-caixa" onMouseLeave={() => setAtivo(null)}
        onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * LARG; setAtivo(Math.max(0, Math.min(pontos.length - 1, Math.round(((px - ESQ) / util) * (pontos.length - 1))))); }}>
        <svg viewBox={`0 0 ${LARG} ${ALT}`} preserveAspectRatio="none" className="graf-svg" role="img" aria-label={`${nome} por dia, com média de 7 dias`}>
          {[0, 0.5, 1].map((t) => (
            <g key={t}><line x1={ESQ} x2={LARG} y1={y(t * teto)} y2={y(t * teto)} className="graf-grade" />
              <text x={ESQ - 4} y={y(t * teto) + 3} textAnchor="end" className="graf-eixo">{Math.round(t * teto)}</text></g>
          ))}
          <path d={caminho("valor")} className="graf-l-dia" />
          <path d={caminho("media")} className="graf-l-media" />
          {pontos.map((p, i) => i % marcas === 0 && <text key={i} x={x(i)} y={ALT - 4} textAnchor="middle" className="graf-eixo">{p.rotulo}</text>)}
          {ativo != null && <line x1={x(ativo)} x2={x(ativo)} y1={10} y2={BASE} className="graf-mira" />}
        </svg>
        {ativo != null && (
          <Dica x={`${(x(ativo) / LARG) * 100}%`} y={4}>
            <strong>{pontos[ativo].rotulo}</strong><br />{pontos[ativo].valor} {nome}<br />média 7 dias: {um(pontos[ativo].media)}
          </Dica>
        )}
      </div>
      <div className="graf-leg-linha"><span><i className="amostra-dia" />por dia</span><span><i className="amostra-media" />média de 7 dias</span></div>
    </div>
  );
}

/** Uma barra só, dividida pelo tempo médio de cada etapa; a maior fica marcada como gargalo. */
export function BarraEtapas({ etapas, formato }: { etapas: { id: string; nome: string; horas: number }[]; formato: (h: number) => string }) {
  const total = etapas.reduce((s, e) => s + e.horas, 0);
  if (!total) return <p className="sub">Nenhum chamado liberado no período.</p>;
  const maior = etapas.reduce((a, b) => (b.horas > a.horas ? b : a));
  return (
    <div className="graf-etapas">
      <div className="graf-et-barra" role="img" aria-label={etapas.map((e) => `${e.nome}: ${formato(e.horas)}`).join(", ")}>
        {etapas.filter((e) => e.horas > 0).map((e) => {
          const i = etapas.indexOf(e);
          return <span key={e.id} style={{ flexGrow: e.horas, background: CORES_CATEGORICAS[i] }} title={`${e.nome}: ${formato(e.horas)}`} />;
        })}
      </div>
      <ul className="graf-et-legenda">
        {etapas.map((e, i) => (
          <li key={e.id} className={e === maior ? "gargalo" : ""}>
            <span className="graf-amostra" style={{ background: CORES_CATEGORICAS[i] }} />
            <span className="graf-leg-nome">{e.nome}{e === maior && <em> · gargalo</em>}</span>
            <span className="graf-leg-valor">{formato(e.horas)}</span>
            <span className="graf-leg-pct">{Math.round((e.horas / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
