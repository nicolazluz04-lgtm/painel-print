// Leitura das respostas do webservice SasIntegra (SOAP) da Sascar. Sem APIs do Deno: testado no vitest do sos-app.
// Os nomes dos campos variam entre os métodos; por isso cada valor é procurado por padrão de nome.

export const WS_SASCAR = "https://sasintegra.sascar.com.br/SasIntegra/SasIntegraWSService";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const unesc = (s: string) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

export function envelope(metodo: string, campos: Record<string, string | number>) {
  const corpo = Object.entries(campos).map(([k, v]) => `<${k}>${esc(String(v))}</${k}>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:web="http://webservice.web.integracao.sascar.com.br/"><soapenv:Header/><soapenv:Body><web:${metodo}>${corpo}</web:${metodo}></soapenv:Body></soapenv:Envelope>`;
}

/** Erro SOAP (faultstring), se houver. */
export const faltaSoap = (xml: string) => (xml.match(/<faultstring>([\s\S]*?)<\/faultstring>/)?.[1] ?? "").trim();

/** Cada <return> da resposta vira um objeto: JSON quando o método devolve JSON, senão as tags filhas (um nível). */
export function itensDaResposta(xml: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const m of xml.matchAll(/<return>([\s\S]*?)<\/return>/g)) {
    const t = m[1].trim(), u = unesc(t).trim();
    if (u.startsWith("{")) {
      try { out.push(JSON.parse(u)); continue; } catch { /* segue como XML */ }
    }
    const o: Record<string, unknown> = {};
    for (const c of t.matchAll(/<([A-Za-z_][\w.-]*)>([^<]*)<\/\1>/g)) if (!(c[1] in o)) o[c[1]] = unesc(c[2]).trim();
    if (Object.keys(o).length) out.push(o);
  }
  return out;
}

function achar(o: Record<string, unknown>, padroes: RegExp[]): string {
  for (const p of padroes) for (const [k, v] of Object.entries(o)) if (p.test(k) && v != null && String(v).trim() !== "") return String(v).trim();
  return "";
}

/** Placa no padrão do sistema. A Sascar marca a 2ª/3ª instalação com sufixo ("GBZ0C63-2"): o sufixo sai. */
export const normalizarPlacaSascar = (p: unknown) => String(p ?? "").trim().toUpperCase().replace(/-\d$/, "").replace(/[^A-Z0-9]/g, "");

/** Última posição gravada pelo sincronismo da Sascar (kv sascar_pos/main, a cada ~2 min): odômetro, data e local. */
export interface PosicaoPainel { km: number | null; em: string; cidade: string; uf: string; lat: number | null; lng: number | null }
export function posicaoDoPainel(p: Record<string, unknown> | null | undefined): PosicaoPainel | null {
  if (!p) return null;
  const km = Math.round(Number(p.odometro));
  const lat = Number(p.lat), lng = Number(p.lng);
  return {
    km: Number.isFinite(km) && km > 0 ? km : null, em: String(p.data ?? ""),
    cidade: String(p.cidade ?? ""), uf: String(p.uf ?? ""),
    lat: Number.isFinite(lat) && lat !== 0 ? lat : null, lng: Number.isFinite(lng) && lng !== 0 ? lng : null,
  };
}

export interface VeiculoSascar { placa: string; id_veiculo: number | null; modelo: string; marca: string }
export function veiculoDoItem(o: Record<string, unknown>): VeiculoSascar | null {
  const placa = normalizarPlacaSascar(achar(o, [/^placa$/i, /placa/i]));
  if (!placa) return null;
  const id = Number(achar(o, [/^idVeiculo$/i, /^id_?veiculo$/i, /^id$/i]));
  return {
    placa, id_veiculo: Number.isFinite(id) && id > 0 ? id : null,
    modelo: achar(o, [/^modelo$/i, /^descricaoModelo$/i, /^modeloVeiculo$/i, /^nomeModelo$/i, /modelo/i]),
    marca: achar(o, [/^marca$/i, /^descricaoMarca$/i, /^fabricante$/i, /marca/i, /fabricante/i]),
  };
}

export interface LeituraKm { km: number; em: string }
/** Odômetro mais recente entre as posições (o maior, em caso de empate na data). */
export function kmDasPosicoes(itens: Record<string, unknown>[]): LeituraKm | null {
  let melhor: LeituraKm | null = null;
  for (const o of itens) {
    const km = Math.round(Number(achar(o, [/^odometro$/i, /odometro/i, /hodometro/i])));
    const em = achar(o, [/^dataPosicao$/i, /dataPosicao/i, /^data$/i]);
    if (!Number.isFinite(km) || km <= 0) continue;
    if (!melhor || em > melhor.em || (em === melhor.em && km > melhor.km)) melhor = { km, em };
  }
  return melhor;
}

/** Data no formato do SasIntegra (yyyy-MM-dd HH:mm:ss, horário de Brasília). */
export function dataSascar(d: Date) {
  const b = new Date(d.getTime() - 3 * 3600_000);
  return b.toISOString().slice(0, 19).replace("T", " ");
}
