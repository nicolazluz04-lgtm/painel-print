// Forma de pagamento exigida para liberar o veículo (botão "Liberado" do card e mudança de etapa).
import { DIAS_FATURADO, NOME_PIX, type FormaPagamento, type TipoPix } from "../domain/liberacao";

export function CamposPagamento({ f, mudar }: { f: FormaPagamento; mudar: (p: Partial<FormaPagamento>) => void }) {
  return (
    <fieldset className="lib-pag">
      <legend>Forma de pagamento *</legend>
      <div className="lib-modos" role="radiogroup" aria-label="Forma de pagamento">
        {(["faturado", "pix"] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={f.modo === m} className={f.modo === m ? "ativo" : ""} onClick={() => mudar({ modo: m })}>
            <strong>{m === "faturado" ? "Faturado" : "PIX"}</strong><small>{m === "faturado" ? "boleto/nota no prazo" : "chave e valor"}</small>
          </button>
        ))}
      </div>
      {f.modo === "faturado" && (
        <div className="lib-dias" role="group" aria-label="Prazo do faturado">
          {DIAS_FATURADO.map((d) => (
            <button key={d} type="button" className={`seg${f.dias === d ? " ativo" : ""}`} aria-pressed={f.dias === d} onClick={() => mudar({ dias: d })}>{d} dias</button>
          ))}
        </div>
      )}
      {f.modo === "pix" && (
        <div className="lib-pix">
          <label className="campo"><span className="campo-rotulo">Tipo da chave *</span>
            <select aria-label="Tipo da chave PIX" value={f.pix_tipo} onChange={(e) => mudar({ pix_tipo: e.target.value as TipoPix })}>
              <option value="">Escolha…</option>{(Object.keys(NOME_PIX) as TipoPix[]).map((t) => <option key={t} value={t}>{NOME_PIX[t]}</option>)}
            </select></label>
          <label className="campo"><span className="campo-rotulo">Chave PIX *</span>
            <input aria-label="Chave PIX" value={f.pix_chave} onChange={(e) => mudar({ pix_chave: e.target.value })} /></label>
          <label className="campo"><span className="campo-rotulo">Valor (R$) *</span>
            <input aria-label="Valor do PIX" inputMode="decimal" placeholder="0,00" value={f.valor} onChange={(e) => mudar({ valor: e.target.value })} /></label>
        </div>
      )}
    </fieldset>
  );
}
