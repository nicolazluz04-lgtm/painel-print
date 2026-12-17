// Regras da aba Financeiro: solicitação de pagamento ao prestador depois que o veículo foi liberado.
// As mesmas regras estão no banco (supabase/migrations/103_sos_financeiro.sql).
import type { Anexo, Pagamento, StatusPagamento, TipoPix } from "./tipos";

export type NovoPagamento = Pick<Pagamento,
  "prestador_nome" | "prestador_documento" | "prestador_telefone" | "servico" | "valor" | "categoria_id" |
  "faturado" | "pix_tipo" | "pix_chave" | "vencimento" | "nota_fiscal" | "pedido_compra" | "observacao"> & { dias_faturado: number | null };

/** Vencimento de um serviço faturado: data da solicitação + prazo em dias (AAAA-MM-DD). */
export function vencimentoFaturado(dias: number, hoje = new Date()): string {
  const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + dias, 12);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Documentos que o analista financeiro precisa anexar para dar o pagamento como feito. */
export const DOCUMENTOS_PAGAMENTO = [
  { id: "comprovante", nome: "Comprovante de pagamento" },
  { id: "nota_fiscal", nome: "Nota fiscal" },
] as const;
export function documentosFaltando(anexos: Pick<Anexo, "documento">[]): string[] {
  return DOCUMENTOS_PAGAMENTO.filter((d) => !anexos.some((a) => a.documento === d.id)).map((d) => d.nome);
}

export const NOME_STATUS_PAGAMENTO: Record<StatusPagamento, string> = {
  pendente: "Pendente · falta comprovante e NF", aprovado: "Aprovado · a pagar", pago: "Pago", recusado: "Recusado",
};
export const NOME_PIX: Record<TipoPix, string> = { cpf: "CPF", cnpj: "CNPJ", email: "E-mail", telefone: "Telefone", aleatoria: "Chave aleatória" };

export function validarPagamento(p: NovoPagamento): string | null {
  if (!p.prestador_nome.trim()) return "Informe o nome do prestador.";
  if (p.faturado) {
    if (!(Number.isInteger(p.dias_faturado) && p.dias_faturado! >= 1 && p.dias_faturado! <= 365)) return "Faturado: informe os dias faturado (1 a 365).";
    if (!(p.valor >= 0)) return "Valor inválido.";
  } else {
    if (!p.pix_tipo) return "PIX: escolha o tipo da chave.";
    if (!p.pix_chave.trim()) return "PIX: informe a chave PIX do prestador.";
    if (!(p.valor > 0)) return "PIX: informe o valor a pagar.";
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

/** Arquivos que o analista anexa ao dar o pagamento como feito (e o valor, quando o faturado veio sem valor). */
export interface DocsPagamento { comprovante?: File[]; nota_fiscal?: File[]; valor?: number }
