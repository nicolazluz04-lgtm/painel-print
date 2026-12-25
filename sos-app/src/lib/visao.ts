import { desenhoDoModelo } from "../domain/tipologia";
// Junta o chamado com os nomes, a cor do atendente, o monitoramento de tempo e a última posição.
import { useMemo, useState } from "react";
import { monitorar, type Monitoramento, type NivelAlerta } from "../domain/alertas";
import { chamadoAberto, normalizarPlaca, situacao, type Situacao } from "../domain/regras";
import type { Chamado, Dados, Filial, FontePosicao, TipoOcorrencia, TipoVeiculo, Usuario } from "../domain/tipos";
import { useChamadosVisiveis, useSOS } from "../data/store";
import { marcosDoChamado, pedidoPendente, type Marcos } from "../domain/campo";
import { analisarRecorrencia, type Recorrencia } from "../domain/recorrencia";
import type { Atualizacao } from "../domain/tipos";

export const COR_SEM_RESPONSAVEL = "#94a3b8";

export interface PosicaoVisao { lat: number; lng: number; quando: string; fonte: FontePosicao | "abertura"; }

export interface ChamadoVisao {
  c: Chamado;
  filial?: Filial;
  atendente?: Usuario;
  cor: string;
  tipoVeiculo?: TipoVeiculo;
  ocorrencia?: TipoOcorrencia;
  mon: Monitoramento;
  situacao: Situacao;
  posicao: PosicaoVisao | null;
  /** Horários de cada passo e tempo por trecho (cronômetro de prazo). */
  marcos: Marcos;
  /** O que está faltando quando aguarda peça/terceiro. */
  pedido: { desde: string; texto: string; quem: string } | null;
  /** Recorrência do mesmo carro até a abertura deste chamado (análise automática). */
  rec: Recorrencia | null;
}

/** Chamado sem tipologia gravada: deduz pelo modelo/marca para mostrar a figura certa (Cavalo, Carreta, Truck, Van). */
function tipoPeloModelo(c: Chamado, d: Dados) {
  if (c.tipo_veiculo_id) return undefined;
  const des = desenhoDoModelo(c.modelo ?? "", c.marca ?? "");
  return des ? d.tipos_veiculo.find((t) => t.desenho === des) : undefined;
}

export function montarVisao(chamados: Chamado[], d: Dados, agora: Date): ChamadoVisao[] {
  const ultimaPos = new Map<string, PosicaoVisao>();
  for (const p of d.posicoes) {
    if (!p.chamado_id) continue;
    const atual = ultimaPos.get(p.chamado_id);
    if (!atual || p.registrado_em > atual.quando) ultimaPos.set(p.chamado_id, { lat: p.lat, lng: p.lng, quando: p.registrado_em, fonte: p.fonte });
  }
  const porChamado = new Map<string, Atualizacao[]>();
  for (const a of d.atualizacoes) { const l = porChamado.get(a.chamado_id); if (l) l.push(a); else porChamado.set(a.chamado_id, [a]); }
  return chamados.map((c) => {
    const ats = porChamado.get(c.id) ?? [];
    const atendente = d.usuarios.find((u) => u.id === c.atendente_id);
    return {
      c, atendente, cor: atendente?.cor ?? COR_SEM_RESPONSAVEL,
      filial: d.filiais.find((f) => f.id === c.filial_id),
      tipoVeiculo: d.tipos_veiculo.find((t) => t.id === c.tipo_veiculo_id) ?? tipoPeloModelo(c, d),
      ocorrencia: d.tipos_ocorrencia.find((t) => t.id === c.tipo_ocorrencia_id),
      mon: monitorar(c, d.config, agora),
      situacao: situacao(c),
      marcos: marcosDoChamado(c, ats, agora.getTime()),
      pedido: pedidoPendente(c, ats),
      rec: analisarRecorrencia(c.placa, d.chamados, d.tipos_ocorrencia, Date.parse(c.aberto_em), c),
      posicao: ultimaPos.get(c.id) ?? (c.lat != null && c.lng != null ? { lat: c.lat, lng: c.lng, quando: c.aberto_em, fonte: c.demo ? "demo" : "abertura" } : null),
    };
  });
}

export function useVisao() {
  const { dados, agora } = useSOS();
  const chamados = useChamadosVisiveis();
  return useMemo(() => montarVisao(chamados, dados, agora), [chamados, dados, agora]);
}

export interface Filtros {
  filial: string; atendente: string; situacao: string; tipo: string; nivel: string; placa: string; de: string; ate: string;
  /** Inclui encerrados/cancelados. */
  todos: boolean;
}
export const FILTROS_VAZIOS: Filtros = { filial: "", atendente: "", situacao: "", tipo: "", nivel: "", placa: "", de: "", ate: "", todos: false };

export function useFiltros(chave: string, inicial: Partial<Filtros> = {}) {
  const [f, setF] = useState<Filtros>(() => {
    try { return { ...FILTROS_VAZIOS, ...inicial, ...JSON.parse(sessionStorage.getItem(`filtros-${chave}`) || "{}") }; } catch { return { ...FILTROS_VAZIOS, ...inicial }; }
  });
  const mudar = (p: Partial<Filtros>) => setF((a) => { const n = { ...a, ...p }; sessionStorage.setItem(`filtros-${chave}`, JSON.stringify(n)); return n; });
  const limpar = () => { sessionStorage.removeItem(`filtros-${chave}`); setF({ ...FILTROS_VAZIOS, ...inicial }); };
  return { f, mudar, limpar };
}

export function aplicarFiltros(lista: ChamadoVisao[], f: Filtros): ChamadoVisao[] {
  const placa = normalizarPlaca(f.placa);
  const de = f.de ? Date.parse(f.de + "T00:00:00") : -Infinity;
  const ate = f.ate ? Date.parse(f.ate + "T23:59:59") : Infinity;
  return lista.filter((v) => {
    if (!f.todos && !f.situacao && !chamadoAberto(v.c)) return false;
    if (f.filial && v.c.filial_id !== f.filial) return false;
    if (f.atendente === "_sem" ? v.c.atendente_id !== null : f.atendente && v.c.atendente_id !== f.atendente) return false;
    if (f.situacao && v.situacao !== f.situacao) return false;
    if (f.tipo && v.c.tipo_veiculo_id !== f.tipo) return false;
    if (f.nivel && v.mon.nivel !== (f.nivel as NivelAlerta)) return false;
    if (placa && !v.c.placa.includes(placa)) return false;
    const t = Date.parse(v.c.aberto_em);
    return t >= de && t <= ate;
  });
}

const PESO: Record<NivelAlerta, number> = { critico: 0, alerta: 1, atencao: 2, normal: 3, liberado: 4 };
/** Ordem dos cards: mais graves primeiro; dentro do nível, há mais tempo sem atualização primeiro. */
export function ordenarPorGravidade(a: ChamadoVisao, b: ChamadoVisao) {
  return PESO[a.mon.nivel] - PESO[b.mon.nivel] || b.mon.minutosSemAtualizacao - a.mon.minutosSemAtualizacao || b.c.numero - a.c.numero;
}
