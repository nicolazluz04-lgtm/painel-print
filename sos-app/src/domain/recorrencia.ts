// Análise automática de recorrência: o mesmo carro voltando a quebrar.
// Roda no próprio painel, com regras sobre o histórico da placa (nada é enviado para fora):
//  · retrabalho: chamado aberto até 7 dias depois de uma liberação;
//  · frequência: chamados da placa em 30 e 90 dias;
//  · mesmo defeito: o mesmo sistema/item (Matriz de Defeitos) ou a mesma ocorrência repetidos em 90 dias.
import type { Chamado, TipoOcorrencia } from "./tipos";

const DIA = 86_400_000;
export const DIAS_RETRABALHO = 7;

export interface Recorrencia {
  nivel: "alta" | "media";
  placa: string;
  vezes30: number; vezes90: number;
  /** Dias entre a liberação anterior e esta abertura, quando ≤ 7 (retrabalho). */
  retornoDias: number | null;
  /** Defeito repetido (sistema/item da matriz ou tipo de ocorrência) e quantas vezes em 90 dias. */
  mesmoDefeito: { nome: string; vezes: number } | null;
  motivos: string[];
  resumo: string;
  recomendacao: string;
  /** Chamados da placa nos últimos 90 dias (mais recente primeiro). */
  chamados: Chamado[];
}

const chaveDefeito = (c: Chamado, tipos: TipoOcorrencia[]) =>
  c.sistema_defeito ? `${c.sistema_defeito}${c.item_defeito ? ` › ${c.item_defeito}` : ""}` : tipos.find((t) => t.id === c.tipo_ocorrencia_id)?.nome ?? "";

/** Analisa a recorrência da placa até o momento `ref` (abertura do chamado analisado, ou agora). */
export function analisarRecorrencia(placa: string, todos: Chamado[], tipos: TipoOcorrencia[], ref: number, atual?: Chamado): Recorrencia | null {
  const da = todos.filter((c) => c.placa === placa && c.etapa !== "cancelado" && Date.parse(c.aberto_em) <= ref && ref - Date.parse(c.aberto_em) <= 90 * DIA)
    .sort((a, b) => b.aberto_em.localeCompare(a.aberto_em));
  if (da.length < 2) return null;
  const base = atual ?? da[0];
  const vezes30 = da.filter((c) => ref - Date.parse(c.aberto_em) <= 30 * DIA).length;
  const vezes90 = da.length;
  // Retrabalho: o chamado analisado abriu poucos dias depois da liberação do anterior.
  const anterior = da.find((c) => c.id !== base.id && c.aberto_em < base.aberto_em);
  const fimAnt = anterior ? Date.parse(anterior.liberado_em ?? anterior.encerrado_em ?? "") : NaN;
  const retorno = Number.isFinite(fimAnt) ? (Date.parse(base.aberto_em) - fimAnt) / DIA : NaN;
  const retornoDias = Number.isFinite(retorno) && retorno >= 0 && retorno <= DIAS_RETRABALHO ? Math.round(retorno * 10) / 10 : null;
  // Mesmo defeito.
  const cont = new Map<string, number>();
  for (const c of da) { const k = chaveDefeito(c, tipos); if (k) cont.set(k, (cont.get(k) ?? 0) + 1); }
  const kBase = chaveDefeito(base, tipos);
  const rep = [...cont].filter(([, n]) => n >= 2).sort((a, b) => (b[0] === kBase ? 1 : 0) - (a[0] === kBase ? 1 : 0) || b[1] - a[1])[0];
  const mesmoDefeito = rep ? { nome: rep[0], vezes: rep[1] } : null;

  const motivos: string[] = [];
  if (retornoDias != null) motivos.push(`voltou ${retornoDias < 1 ? "no mesmo dia" : `${String(retornoDias).replace(".", ",")} dia(s)`} depois de liberado`);
  if (vezes30 >= 2) motivos.push(`${vezes30}ª vez em 30 dias`);
  else motivos.push(`${vezes90} chamados em 90 dias`);
  if (mesmoDefeito) motivos.push(`${mesmoDefeito.vezes}× o mesmo defeito: ${mesmoDefeito.nome}`);

  const alta = retornoDias != null || vezes30 >= 3 || (mesmoDefeito?.vezes ?? 0) >= 3 || (vezes30 >= 2 && !!mesmoDefeito && mesmoDefeito.nome === kBase);
  const media = vezes30 >= 2 || (mesmoDefeito?.vezes ?? 0) >= 2;
  if (!alta && !media) return null;

  const recomendacao = retornoDias != null
    ? "Possível retrabalho: confira com o prestador o serviço anterior e peça garantia antes de pagar de novo."
    : mesmoDefeito
      ? `Defeito repetido em "${mesmoDefeito.nome}": programe uma revisão desse sistema na oficina, não só o socorro.`
      : "Carro quebrando com frequência: agende uma inspeção preventiva completa.";
  return { nivel: alta ? "alta" : "media", placa, vezes30, vezes90, retornoDias, mesmoDefeito, motivos,
    resumo: motivos.join(" · "), recomendacao, chamados: da };
}

/** Placas recorrentes entre os chamados abertos nos últimos 30 dias (mais grave primeiro). */
export function placasRecorrentes(chamados: Chamado[], tipos: TipoOcorrencia[], agora: number): Recorrencia[] {
  const placas = [...new Set(chamados.filter((c) => c.etapa !== "cancelado" && agora - Date.parse(c.aberto_em) <= 30 * DIA).map((c) => c.placa))];
  return placas.map((p) => analisarRecorrencia(p, chamados, tipos, agora)).filter((r): r is Recorrencia => !!r)
    .sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "alta" ? -1 : 1) || (b.retornoDias != null ? 1 : 0) - (a.retornoDias != null ? 1 : 0) || b.vezes30 - a.vezes30);
}
