// Ilustrações próprias em estilo desenho técnico: vista lateral, só contornos, sem preenchimento.
import type { Desenho } from "../domain/tipos";

const roda = (cx: number, cy = 25, r = 4) => (
  <g key={`r${cx}`}><circle cx={cx} cy={cy} r={r} /><circle cx={cx} cy={cy} r={r * 0.4} /></g>
);

const DESENHOS: Record<Desenho, React.JSX.Element> = {
  van: (
    <>
      <path d="M6 25 H4 V12 Q4 8 8 8 H40 Q44 8 47 11 L54 17 Q58 18 58 21 V25 H56" />
      <path d="M20 25 H42" /><path d="M44 11 L50 17 H42 V11 Z" /><path d="M10 11 H20 V17 H10 Z" /><path d="M24 11 H36 V17 H24 Z" />
      <path d="M38 8 V25" />{roda(14)}{roda(49)}
    </>
  ),
  toco: (
    <>
      <path d="M3 22 V6 H38 V22 Z" /><path d="M38 22 V10 H50 L57 16 V25 H55" /><path d="M42 12 H49 L53 16 H42 Z" />
      <path d="M3 22 V25 H7" /><path d="M15 25 H41" /><path d="M38 6 V22" /><path d="M8 6 V22 M28 6 V22" strokeDasharray="1 2" />
      {roda(11)}{roda(47)}
    </>
  ),
  caminhao: (
    <>
      <path d="M3 22 V6 H38 V22 Z" /><path d="M38 22 V10 H50 L57 16 V25 H55" /><path d="M42 12 H49 L53 16 H42 Z" />
      <path d="M3 22 V25 H5" /><path d="M23 25 H41" /><path d="M38 6 V22" /><path d="M8 6 V22 M28 6 V22" strokeDasharray="1 2" />
      {roda(9)}{roda(19)}{roda(47)}
    </>
  ),
  cavalo: (
    <>
      <path d="M26 25 H22 V20 H34" /><path d="M34 20 V6 Q34 4 36 4 H46 Q48 4 49 6 L56 14 Q59 15 59 18 V25 H57" />
      <path d="M38 7 H46 L52 14 H38 Z" /><path d="M42 25 H48" /><path d="M24 18 H32" /><path d="M30 16 V20" />
      <path d="M36 2 V4 M40 2 V4" />{roda(30)}{roda(38)}{roda(52)}
    </>
  ),
  carreta: (
    <>
      <path d="M2 21 V5 H50 V21 Z" /><path d="M50 15 H58 V18" /><path d="M2 21 H14 M42 21 H50" />
      <path d="M10 5 V21 M20 5 V21 M30 5 V21 M40 5 V21" strokeDasharray="1 2" /><path d="M54 21 V25 M52 25 H56" />
      {roda(22)}{roda(30)}{roda(38)}
    </>
  ),
  guincho: (
    <>
      <path d="M3 21 H38 V25" /><path d="M38 21 V9 H49 L56 15 V25 H55" /><path d="M41 11 H48 L52 15 H41 Z" />
      <path d="M8 21 L30 7 L34 9 L14 21" /><path d="M30 7 L30 15 M28 15 Q30 18 32 15" />
      <path d="M3 21 V25 H6" /><path d="M14 25 H39" />{roda(10)}{roda(46)}
    </>
  ),
  prancha: (
    <>
      <path d="M2 19 L6 17 H40 V21 H2 Z" /><path d="M40 21 V9 H50 L57 15 V25 H55" /><path d="M43 11 H49 L53 15 H43 Z" />
      <path d="M8 17 L14 12 H30 L34 17" /><path d="M16 12 V9 H26 L29 12" /><path d="M14 21 V25 M18 25 H42" />
      {roda(10)}{roda(47)}<circle cx="18" cy="17" r="2" /><circle cx="28" cy="17" r="2" />
    </>
  ),
  leve: (
    <>
      <path d="M6 23 H3 V17 Q3 15 6 14 L14 13 L21 7 H38 L46 13 L56 15 Q60 16 60 20 V23 H57" />
      <path d="M22 9 H29 V13 H17 Z" /><path d="M32 9 H37 L43 13 H32 Z" /><path d="M18 23 H45" /><path d="M30 13 V21" />
      {roda(12, 23)}{roda(51, 23)}
    </>
  ),
  onibus: (
    <>
      <path d="M6 25 H3 V7 Q3 4 6 4 H56 Q60 4 60 8 V25 H57" /><path d="M16 25 H45" />
      <path d="M6 8 H14 V15 H6 Z M17 8 H25 V15 H17 Z M28 8 H36 V15 H28 Z M39 8 H47 V15 H39 Z" />
      <path d="M50 8 H57 V22 H50 Z" /><path d="M3 18 H48" />{roda(11)}{roda(50)}
    </>
  ),
};

export function VehicleIcon({ desenho, largura = 64, titulo }: { desenho: Desenho | null | undefined; largura?: number; titulo?: string }) {
  const d = desenho && DESENHOS[desenho] ? desenho : "caminhao";
  return (
    <svg viewBox="0 0 62 31" width={largura} height={(largura * 31) / 62} fill="none" stroke="currentColor" strokeWidth={1.3}
      strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={titulo ?? d} className="veiculo-svg">
      <title>{titulo ?? d}</title>
      {DESENHOS[d]}
      <path d="M1 29.5 H61" strokeWidth={0.6} strokeDasharray="2 2" opacity={0.5} />
    </svg>
  );
}

export const DESENHOS_DISPONIVEIS: { id: Desenho; nome: string }[] = [
  { id: "van", nome: "Van" }, { id: "toco", nome: "Toco (2 eixos)" }, { id: "caminhao", nome: "Truck (3 eixos)" }, { id: "cavalo", nome: "Cavalo mecânico" }, { id: "carreta", nome: "Carreta" },
  { id: "guincho", nome: "Guincho" }, { id: "prancha", nome: "Prancha" }, { id: "leve", nome: "Veículo leve" }, { id: "onibus", nome: "Ônibus" },
];

/** Desenhos do painel antigo (traço preto, fundo transparente). Os tipos sem desenho próprio lá usam o traço acima. */
const FOTO: Partial<Record<Desenho, string>> = { cavalo: "cavalo", carreta: "carreta", prancha: "carreta", toco: "toco", caminhao: "truck", guincho: "toco", van: "van" };

export function FiguraVeiculo({ desenho, largura = 120, titulo }: { desenho: Desenho | null | undefined; largura?: number; titulo?: string }) {
  const f = FOTO[desenho ?? "caminhao"];
  if (!f) return <VehicleIcon desenho={desenho} largura={largura} titulo={titulo} />;
  return <img className={`veic-foto veic-${f}`} src={`./veiculos/${f}.webp`} alt={titulo ?? desenho ?? "veículo"} title={titulo} draggable={false} style={{ width: largura }} />;
}
