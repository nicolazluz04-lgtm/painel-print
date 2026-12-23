// Liberação do veículo: só libera com a forma de pagamento do prestador informada.
// Faturado (com o prazo em dias) ou PIX (tipo da chave, chave e valor). Fica escrito na linha do tempo do chamado.
export type TipoPix = "cpf" | "cnpj" | "email" | "telefone" | "aleatoria";
export const NOME_PIX: Record<TipoPix, string> = { cpf: "CPF", cnpj: "CNPJ", email: "E-mail", telefone: "Telefone", aleatoria: "Chave aleatória" };
export const DIAS_FATURADO = [7, 14, 21, 28, 30, 45, 60];

export interface FormaPagamento { modo: "" | "faturado" | "pix"; dias: number | null; pix_tipo: TipoPix | ""; pix_chave: string; valor: string }
export const FORMA_VAZIA: FormaPagamento = { modo: "", dias: null, pix_tipo: "", pix_chave: "", valor: "" };

/** Marca que identifica, na descrição da liberação, que a forma de pagamento foi informada. */
export const MARCA_PAGAMENTO = "Forma de pagamento:";

/** "1.234,56" / "1234.56" / "R$ 850" → número (ou NaN). */
export function lerValor(v: string) {
  const t = v.replace(/[^\d,.-]/g, "");
  const n = t.includes(",") ? Number(t.replace(/\./g, "").replace(",", ".")) : Number(t);
  return t ? n : NaN;
}

export function erroFormaPagamento(f: FormaPagamento): string | null {
  if (!f.modo) return "Informe a forma de pagamento (Faturado ou PIX) para liberar o veículo.";
  if (f.modo === "faturado") return f.dias && f.dias > 0 ? null : "Faturado: escolha o prazo em dias.";
  if (!f.pix_tipo) return "PIX: escolha o tipo da chave.";
  if (!f.pix_chave.trim()) return "PIX: informe a chave.";
  const v = lerValor(f.valor);
  if (!(v > 0)) return "PIX: informe o valor.";
  return null;
}

export function textoFormaPagamento(f: FormaPagamento) {
  if (f.modo === "faturado") return `${MARCA_PAGAMENTO} Faturado ${f.dias} dias`;
  const v = lerValor(f.valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return `${MARCA_PAGAMENTO} PIX (${NOME_PIX[f.pix_tipo as TipoPix]}: ${f.pix_chave.trim()}) · ${v}`;
}

/** A liberação (etapa "liberado") só passa com a forma de pagamento na descrição. */
export function liberacaoSemPagamento(a: { tipo: string; etapa?: string | null; descricao: string }) {
  return a.tipo === "etapa" && a.etapa === "liberado" && !a.descricao.includes(MARCA_PAGAMENTO);
}
