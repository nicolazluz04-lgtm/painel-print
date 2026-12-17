// Regras da abertura de O.S. (chamado SOS), usadas pela janela de abertura e testadas no vitest.
import { placaValida } from "./regras";
import type { Carga } from "./tipos";

export interface FormAbertura {
  placa: string; filial_id: string; carga: Carga | ""; tipo_ocorrencia_id: string; descricao: string;
  km: string; lat: string; lng: string;
  /** Matriz de Defeitos: grupo, item e falha são obrigatórios; o complemento, quando a falha pede. */
  grupo_defeito: string; item_defeito: string; falha_defeito: string; complemento_defeito: string; complemento_obrigatorio: boolean;
}

/** Devolve a primeira pendência do formulário, ou null se pode abrir. */
export function pendenciaAbertura(f: FormAbertura, coordenadaValida: (lat: number, lng: number) => boolean): string | null {
  if (!placaValida(f.placa)) return "Placa inválida (ex.: ABC1234 ou ABC1D23).";
  if (f.carga !== "carregado" && f.carga !== "vazio") return "Informe se o veículo está carregado ou vazio.";
  if (!f.filial_id) return "Escolha a filial.";
  if (!f.grupo_defeito || !f.item_defeito || !f.falha_defeito) return "Escolha o defeito na Matriz de Defeitos (grupo, item e falha).";
  if (f.complemento_obrigatorio && !f.complemento_defeito.trim()) return "Preencha o complemento do defeito.";
  if (!f.tipo_ocorrencia_id) return "Escolha o tipo de ocorrência.";
  if (!f.descricao.trim()) return "Descreva o problema.";
  if (f.km && !(Number(f.km) >= 0)) return "Quilometragem inválida.";
  const lat = f.lat ? Number(f.lat.replace(",", ".")) : null, lng = f.lng ? Number(f.lng.replace(",", ".")) : null;
  if ((lat != null || lng != null) && !(lat != null && lng != null && coordenadaValida(lat, lng))) return "Coordenadas inválidas.";
  return null;
}
