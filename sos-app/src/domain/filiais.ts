// As 14 filiais da Print (mesma lista do painel atual, sem "Diversos").
// Fixas: aparecem sempre na abertura de O.S. e são criadas no banco pela migração 105.
// Coordenadas: as bases do painel atual quando existem; nas demais, o centro da cidade (ajustável em Cadastros › Filiais).
import type { Filial } from "./tipos";

export const FILIAIS_PRINT: Filial[] = [
  { id: "fi-belem", nome: "Belém", cidade: "Belém", uf: "PA", telefone: "", lat: -1.3724, lng: -48.3836, ativo: true },
  { id: "fi-brasilia", nome: "Brasília", cidade: "Brasília", uf: "DF", telefone: "", lat: -15.8792, lng: -48.0544, ativo: true },
  { id: "fi-campo-grande", nome: "Campo Grande", cidade: "Campo Grande", uf: "MS", telefone: "", lat: -20.4921, lng: -54.6174, ativo: true },
  { id: "fi-curitiba", nome: "Curitiba", cidade: "Curitiba", uf: "PR", telefone: "", lat: -25.4331, lng: -49.1625, ativo: true },
  { id: "fi-distrito-federal", nome: "Distrito Federal", cidade: "Brasília", uf: "DF", telefone: "", lat: -15.7939, lng: -47.8828, ativo: true },
  { id: "fi-feira-de-santana", nome: "Feira de Santana", cidade: "Feira de Santana", uf: "BA", telefone: "", lat: -12.2321, lng: -38.9579, ativo: true },
  { id: "fi-manaus", nome: "Manaus", cidade: "Manaus", uf: "AM", telefone: "", lat: -3.119, lng: -60.0217, ativo: true },
  { id: "fi-porto-velho", nome: "Porto Velho", cidade: "Porto Velho", uf: "RO", telefone: "", lat: -8.7991, lng: -63.8026, ativo: true },
  { id: "fi-recife", nome: "Recife", cidade: "Recife", uf: "PE", telefone: "", lat: -8.08, lng: -34.9434, ativo: true },
  { id: "fi-salvador", nome: "Salvador", cidade: "Salvador", uf: "BA", telefone: "", lat: -12.9714, lng: -38.5014, ativo: true },
  { id: "fi-sao-paulo", nome: "São Paulo", cidade: "São Paulo", uf: "SP", telefone: "", lat: -23.5505, lng: -46.6333, ativo: true },
  { id: "fi-serra-es", nome: "Serra ES", cidade: "Serra", uf: "ES", telefone: "", lat: -20.1201, lng: -40.3016, ativo: true },
  { id: "fi-uberaba", nome: "Uberaba", cidade: "Uberaba", uf: "MG", telefone: "", lat: -19.7472, lng: -47.9381, ativo: true },
  { id: "fi-vitoria-da-conquista", nome: "Vitória da Conquista", cidade: "Vitória da Conquista", uf: "BA", telefone: "", lat: -14.8983, lng: -40.8438, ativo: true },
];
export const IDS_FILIAIS_PRINT = new Set(FILIAIS_PRINT.map((f) => f.id));
