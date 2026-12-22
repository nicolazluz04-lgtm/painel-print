// Consulta da placa na Sascar para a abertura de O.S. (modelo e KM).
// Sistema real: Edge Function sos-sascar-veiculo (credenciais da Sascar ficam no servidor).
// Demonstração: lê o cadastro fictício deste navegador e avisa que não é a Sascar.
import type { Dados } from "../domain/tipos";
import { sb } from "../data/supabase";

export interface ConsultaSascar {
  encontrado: boolean; modelo: string; marca: string; km: number | null; km_em: string | null; fonte: "sascar" | "demonstracao";
  /** De onde veio o modelo (a Sascar não informa): cadastro, chamado anterior ou O.S. do painel antigo. */
  modelo_fonte?: string | null; na_sascar?: boolean;
  /** Tipologia gravada na última O.S. do painel antigo (cavalo, truck, van, carreta). */
  tipologia?: string | null; cidade?: string | null; uf?: string | null;
}

export async function consultarPlacaSascar(modo: "demo" | "supabase", dados: Dados, placa: string): Promise<ConsultaSascar> {
  if (modo === "demo") {
    await new Promise((r) => setTimeout(r, 350));
    const v = dados.veiculos.find((x) => x.placa === placa);
    if (!v) return { encontrado: false, modelo: "", marca: "", km: null, km_em: null, fonte: "demonstracao" };
    const mod = dados.modelos.find((m) => m.id === v.modelo_id);
    const marca = dados.marcas.find((m) => m.id === mod?.marca_id)?.nome ?? "";
    return { encontrado: true, modelo: mod?.nome ?? "", marca, km: v.km ?? null, km_em: null, fonte: "demonstracao" };
  }
  const r = await sb().functions.invoke("sos-sascar-veiculo", { body: { placa } });
  if (r.error) {
    const corpo = await (r.error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(corpo?.erro ?? "Não foi possível consultar a Sascar agora.");
  }
  const d = r.data as Partial<ConsultaSascar>;
  return { encontrado: !!d.encontrado, modelo: d.modelo ?? "", marca: d.marca ?? "", km: d.km ?? null, km_em: d.km_em ?? null, fonte: "sascar",
    modelo_fonte: d.modelo_fonte ?? null, tipologia: d.tipologia ?? null, na_sascar: d.na_sascar, cidade: d.cidade ?? null, uf: d.uf ?? null };
}
