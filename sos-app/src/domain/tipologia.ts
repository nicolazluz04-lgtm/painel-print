// Tipologia do veículo (Van, Toco, Truck, Carreta, Cavalo…) para a figura do card e da abertura de O.S.
// Quando a placa não tem cadastro, a tipologia é deduzida do texto do modelo/marca ou da O.S. do painel antigo.
import type { Desenho } from "./tipos";

/** Tipologias em destaque na abertura (as do painel antigo), na ordem dos botões. */
export const TIPOLOGIAS_PRINCIPAIS: { desenho: Desenho; nome: string }[] = [
  { desenho: "van", nome: "Van" }, { desenho: "toco", nome: "Toco" }, { desenho: "caminhao", nome: "Truck" }, { desenho: "carreta", nome: "Carreta" }, { desenho: "cavalo", nome: "Cavalo" },
];

const sem = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Tipologia gravada no painel antigo ("cavalo", "truck", "van", "carreta"…) → desenho do sistema. */
export function desenhoDaTipologia(t: string | null | undefined): Desenho | null {
  const x = sem(String(t ?? "")).trim();
  if (!x) return null;
  if (/cavalo|trator|tractor/.test(x)) return "cavalo";
  if (/carreta|semi.?reboque|reboque|bitrem|rodotrem/.test(x)) return "carreta";
  if (/prancha/.test(x)) return "prancha";
  if (/guincho/.test(x)) return "guincho";
  if (/van|furgao|utilitario/.test(x)) return "van";
  if (/onibus/.test(x)) return "onibus";
  if (/leve|passeio|pick.?up|picape/.test(x)) return "leve";
  if (/toco|3\/4|vuc|4x2/.test(x)) return "toco";
  if (/truck|caminhao|6x[24]|8x[24]/.test(x)) return "caminhao";
  return null;
}

/** Deduz a tipologia pelo modelo/marca (ex.: "19.360 Constellation Tractor", "Actros 2045", "G370 A4X2" → cavalo). */
export function desenhoDoModelo(modelo: string, marca = ""): Desenho | null {
  const m = sem(`${modelo} ${marca}`);
  if (!m.trim()) return null;
  if (/semi.?reboque|semirreboque|carreta|reboque|bitrem|rodotrem|randon|librelato|facchini|guerra|noma\b|krone|schmitz/.test(m)) return "carreta";
  if (/prancha/.test(m)) return "prancha";
  if (/guincho/.test(m)) return "guincho";
  if (/sprinter|daily|master|ducato|boxer|jumper|transit|iveco 35|furgao|\bvan\b|kombi|expert|trafic/.test(m)) return "van";
  if (/onibus|\bo ?500|marcopolo|caio|busscar/.test(m)) return "onibus";
  if (/strada|saveiro|montana|hilux|s10|ranger|toro|amarok|fiorino|gol\b|uno\b|onix/.test(m)) return "leve";
  // Cavalo mecânico: "tractor/trator/cavalo", sufixo "ctc", Scania "A4X2/A6X2", e linhas rodoviárias de cavalo.
  if (/tractor|trator|cavalo|\bctc\b|\ba ?[46]x[24]\b|actros|axor|\bfh ?\d|\bfm ?\d|stralis|s-?way|\br ?\d{3}\b|\bg ?\d{3} ?a|\bp ?\d{3} ?a|tgx|xf ?\d|meteor/.test(m)) return "cavalo";
  // Rígidos: Toco (2 eixos) ou Truck (3+ eixos). Pelo eixo escrito; senão pelo peso bruto do nome (13.190 → toco; 24.280 → truck).
  if (/\btoco\b|3\/4|\bvuc\b|accelo|delivery|\b4x2\b/.test(m)) return "toco";
  if (/\btruck\b|\b6x[24]\b|\b8x[24]\b|bitruck/.test(m)) return "caminhao";
  // VW/Ford "13.190", "24-280"; Mercedes "1719", "2430" (dois primeiros dígitos = toneladas)
  const pbt = m.match(/\b(\d{1,2})[.-]\d{3}\b/) ?? m.match(/\b(\d{2})\d{2}\b/);
  if (pbt && /atego|constellation|cargo|worker|\bvw\b|volkswagen|mercedes|\bmb\b|ford|tector|vertis|\d{1,2}[.-]\d{3}/.test(m)) return Number(pbt[1]) >= 20 ? "caminhao" : "toco";
  if (/\bvm ?\d/.test(m)) return "caminhao";
  if (/atego|accelo|constellation|cargo|tector|vertis|\bvw ?\d|\bp ?\d{3}\b|\bg ?\d{3}\b|caminhao/.test(m)) return "toco";
  return null;
}
