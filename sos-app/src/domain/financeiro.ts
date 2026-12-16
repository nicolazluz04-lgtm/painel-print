// Regras da aba Financeiro: solicitação de pagamento ao prestador depois que o veículo foi liberado.
// As mesmas regras estão no banco (supabase/migrations/103_sos_financeiro.sql).
import type { Pagamento, StatusPagamento, TipoPix } from "./tipos";

export type NovoPagamento = Pick<Pagamento,
  "prestador_nome" | "prestador_documento" | "prestador_telefone" | "servico" | "valor" | "categoria_id" |
  "faturado" | "pix_tipo" | "pix_chave" | "vencimento" | "nota_fiscal" | "pedido_compra" | "observacao">;

export const NOME_STATUS_PAGAMENTO: Record<StatusPagamento, string> = {
  pendente: "Aguardando aprovação", aprovado: "Aprovado · a pagar", pago: "Pago", recusado: "Recusado",
};
export const NOME_PIX: Record<TipoPix, string> = { cpf: "CPF", cnpj: "CNPJ", email: "E-mail", telefone: "Telefone", aleatoria: "Chave aleatória" };

export function validarPagamento(p: NovoPagamento): string | null {
  if (!p.prestador_nome.trim()) return "Informe o nome do prestador.";
  if (!p.servico.trim()) return "Descreva o serviço prestado.";
  if (!(p.valor > 0)) return "Informe o valor a pagar.";
  if (p.faturado) {
    if (!p.vencimento) return "Serviço faturado: informe o vencimento.";
  } else {
    if (!p.pix_tipo) return "Pagamento por PIX: escolha o tipo da chave.";
    if (!p.pix_chave.trim()) return "Pagamento por PIX: informe a chave PIX.";
  }
  return null;
}

export type AcaoPagamento = "aprovar" | "pagar" | "recusar";
export const NOME_ACAO: Record<AcaoPagamento, string> = { aprovar: "Aprovar", pagar: "Marcar como pago", recusar: "Recusar" };

/** Próximo status para a ação, ou mensagem de erro. Pago e recusado são finais. */
export function transicaoPagamento(atual: StatusPagamento, acao: AcaoPagamento, motivo = ""): StatusPagamento | string {
  if (atual === "pago" || atual === "recusado") return "Esta solicitação já foi finalizada.";
  if (acao === "recusar") return motivo.trim() ? "recusado" : "Informe o motivo da recusa.";
  if (acao === "aprovar") return atual === "pendente" ? "aprovado" : "A solicitação já está aprovada.";
  return "pago";
}
