// Passo "Pagamento" do card (Faturado com dias, ou PIX com chave e valor) e a confirmação do analista financeiro,
// que exige o comprovante de pagamento e a nota fiscal (sem os dois, fica pendente).
import { useState } from "react";
import { NOME_ACAO, NOME_PIX, NOME_STATUS_PAGAMENTO, validarPagamento, vencimentoFaturado, type AcaoPagamento, type NovoPagamento } from "../domain/financeiro";
import { formatarPlaca } from "../domain/regras";
import type { Chamado, Pagamento, TipoPix } from "../domain/tipos";
import { useSOS } from "../data/store";
import { data, moeda } from "../lib/formato";
import { Campo, Modal, SeletorArquivos } from "./ui";

export function lerValor(t: string) { return Number(t.replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); }

type Forma = "" | "faturado" | "pix";
const PRAZOS = [7, 14, 21, 28, 30, 45];

/** Passo "Pagamento" do card: escolhe Faturado (dias) ou PIX (chave e valor) e envia ao financeiro. */
export function ModalSolicitarPagamento({ c, aoFechar }: { c: Chamado; aoFechar: () => void }) {
  const { dados, eu, solicitarPagamento, avisar } = useSOS();
  const [forma, setForma] = useState<Forma>("");
  const [f, setF] = useState({
    prestador_nome: "", prestador_documento: "", prestador_telefone: "", servico: "", valor: "", categoria_id: dados.categorias_despesa[0]?.id ?? "",
    pix_tipo: "" as TipoPix | "", pix_chave: "", dias: "", nota_fiscal: "", pedido_compra: "", observacao: "",
  });
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const set = (x: Partial<typeof f>) => setF((a) => ({ ...a, ...x }));
  const tipo = dados.tipos_veiculo.find((t) => t.id === c.tipo_veiculo_id);
  const filial = dados.filiais.find((x) => x.id === c.filial_id);
  const ocorr = dados.tipos_ocorrencia.find((x) => x.id === c.tipo_ocorrencia_id);
  const anteriores = dados.pagamentos.filter((p) => p.chamado_id === c.id);
  const dias = Number(f.dias);
  const venc = forma === "faturado" && Number.isInteger(dias) && dias >= 1 && dias <= 365 ? vencimentoFaturado(dias) : null;

  async function enviar() {
    if (!forma) return setErro("Escolha a forma: Faturado ou PIX.");
    const faturado = forma === "faturado";
    const p: NovoPagamento = {
      prestador_nome: f.prestador_nome.trim(), prestador_documento: f.prestador_documento.trim(), prestador_telefone: f.prestador_telefone.trim(),
      servico: f.servico.trim() || `${ocorr?.nome ?? "Serviço"} · O.S. #${c.numero}`, valor: f.valor.trim() ? lerValor(f.valor) : 0, categoria_id: f.categoria_id || null, faturado,
      pix_tipo: faturado ? null : (f.pix_tipo || null), pix_chave: faturado ? "" : f.pix_chave.trim(), vencimento: null, dias_faturado: faturado ? (f.dias.trim() ? dias : null) : null,
      nota_fiscal: f.nota_fiscal.trim(), pedido_compra: f.pedido_compra.trim(), observacao: f.observacao.trim(),
    };
    const e = validarPagamento(p);
    if (e) return setErro(e);
    setErro(""); setSalvando(true);
    try {
      const novo = await solicitarPagamento(c, p, arquivos);
      avisar("ok", `O.S. #${c.numero} enviada para pagamento (#${novo.numero}). Já está no Financeiro.`);
      aoFechar();
    } catch (x) { setErro((x as Error).message); setSalvando(false); }
  }

  return (
    <Modal largura={640} aoFechar={aoFechar} nome="Enviar para pagamento"
      titulo={<>Enviar para pagamento · <span className="mono">{formatarPlaca(c.placa)}</span> <small className="sub">OS #{c.numero}</small></>}
      rodape={<><button className="btn btn-sec" onClick={aoFechar}>Cancelar</button><button className="btn btn-pri" disabled={salvando} onClick={enviar}>{salvando ? "Enviando…" : "OK · enviar ao financeiro"}</button></>}>
      <p className="sub pg-resumo">{tipo?.nome ?? "Veículo"} · {filial?.nome ?? "—"} · motorista {c.motorista_nome || "—"} · pedido por <strong>{eu.nome}</strong></p>
      {anteriores.length > 0 && <p className="nota-alerta">Este chamado já tem {anteriores.length} solicitação(ões): {anteriores.map((p) => `#${p.numero} (${NOME_STATUS_PAGAMENTO[p.status]})`).join(", ")}.</p>}
      <div className="pg-escolha" role="radiogroup" aria-label="Forma de pagamento">
        <button type="button" role="radio" aria-checked={forma === "faturado"} className={forma === "faturado" ? "ativo" : ""} onClick={() => setForma("faturado")}>
          <strong>Faturado</strong><small>paga no vencimento · informe os dias</small></button>
        <button type="button" role="radio" aria-checked={forma === "pix"} className={forma === "pix" ? "ativo" : ""} onClick={() => setForma("pix")}>
          <strong>PIX</strong><small>chave PIX e valor do prestador</small></button>
      </div>
      {forma && <div className="form-grade">
        <Campo rotulo="Prestador *"><input value={f.prestador_nome} onChange={(e) => set({ prestador_nome: e.target.value })} placeholder="Nome ou razão social" /></Campo>
        <Campo rotulo="CPF / CNPJ"><input value={f.prestador_documento} onChange={(e) => set({ prestador_documento: e.target.value })} /></Campo>
        {forma === "faturado" ? <>
          <div className="campo">
            <label className="campo-rotulo" htmlFor="pg-dias">Dias faturado *</label>
            <input id="pg-dias" type="number" min={1} max={365} inputMode="numeric" value={f.dias} onChange={(e) => set({ dias: e.target.value })} placeholder="Ex.: 28" />
            <div className="pg-prazos">{PRAZOS.map((d) => <button type="button" key={d} className={Number(f.dias) === d ? "ativo" : ""} onClick={() => set({ dias: String(d) })}>{d} dias</button>)}</div>
            <small className="campo-dica">{venc ? <>Vencimento: <strong>{data(venc)}</strong></> : "O vencimento é calculado a partir de hoje."}</small>
          </div>
          <Campo rotulo="Valor (se já souber)"><input inputMode="decimal" value={f.valor} onChange={(e) => set({ valor: e.target.value })} placeholder="0,00 · ou o financeiro preenche com a NF" /></Campo>
        </> : <>
          <Campo rotulo="Tipo da chave PIX *"><select value={f.pix_tipo} onChange={(e) => set({ pix_tipo: e.target.value as TipoPix })}>
            <option value="">Escolha…</option>{Object.entries(NOME_PIX).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
          <Campo rotulo="Chave PIX *"><input value={f.pix_chave} onChange={(e) => set({ pix_chave: e.target.value })} /></Campo>
          <Campo rotulo="Valor (R$) *"><input inputMode="decimal" value={f.valor} onChange={(e) => set({ valor: e.target.value })} placeholder="0,00" /></Campo>
        </>}
        <Campo rotulo="Pedido de compras (se tiver)"><input value={f.pedido_compra} onChange={(e) => set({ pedido_compra: e.target.value })} placeholder="Nº do pedido" /></Campo>
        <details className="campo largo pg-mais">
          <summary>Mais informações (serviço, telefone, categoria, observação, orçamento)</summary>
          <div className="form-grade">
            <Campo rotulo="Serviço prestado" largo><input value={f.servico} onChange={(e) => set({ servico: e.target.value })} placeholder={`${ocorr?.nome ?? "Serviço"} · O.S. #${c.numero}`} /></Campo>
            <Campo rotulo="Telefone do prestador"><input type="tel" value={f.prestador_telefone} onChange={(e) => set({ prestador_telefone: e.target.value })} /></Campo>
            <Campo rotulo="Categoria"><select value={f.categoria_id} onChange={(e) => set({ categoria_id: e.target.value })}>
              {dados.categorias_despesa.map((k) => <option key={k.id} value={k.id}>{k.nome}</option>)}</select></Campo>
            <Campo rotulo="Observação para o financeiro" largo><textarea rows={2} value={f.observacao} onChange={(e) => set({ observacao: e.target.value })} /></Campo>
            <div className="campo largo"><span className="campo-rotulo">Orçamento ou fotos</span><SeletorArquivos arquivos={arquivos} aoMudar={setArquivos} /></div>
          </div>
        </details>
      </div>}
      {erro && <p className="erro-texto" role="alert">{erro}</p>}
    </Modal>
  );
}

export function ModalDecisao({ p, acao, aoFechar }: { p: Pagamento; acao: AcaoPagamento; aoFechar: () => void }) {
  const { decidirPagamento, avisar, eu, dados } = useSOS();
  const os = dados.chamados.find((c) => c.id === p.chamado_id)?.numero;
  const hoje = new Date().toISOString().slice(0, 10);
  const [motivo, setMotivo] = useState("");
  const [comprovante, setComprovante] = useState<File[]>([]);
  const [nota, setNota] = useState<File[]>([]);
  const [valor, setValor] = useState("");
  const [pagoEm, setPagoEm] = useState(hoje);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const pagar = acao === "pagar";
  const ja = dados.anexos.filter((a) => a.pagamento_id === p.id);
  const temComp = ja.some((a) => a.documento === "comprovante") || comprovante.length > 0;
  const temNota = ja.some((a) => a.documento === "nota_fiscal") || nota.length > 0;
  const semValor = !(p.valor > 0);
  const pronto = temComp && temNota && (!semValor || lerValor(valor) > 0);
  async function confirmar() {
    if (pagar && !pronto) return setErro(`Falta ${[!temComp && "o comprovante de pagamento", !temNota && "a nota fiscal", semValor && !(lerValor(valor) > 0) && "o valor pago"].filter(Boolean).join(" e ")}. Sem isso fica pendente.`);
    setSalvando(true); setErro("");
    try {
      await decidirPagamento(p, acao, motivo, [], pagar ? pagoEm : undefined, pagar ? { comprovante, nota_fiscal: nota, valor: semValor ? lerValor(valor) : undefined } : undefined);
      avisar("ok", pagar ? `Pagamento #${p.numero} confirmado por ${eu.nome}, com comprovante e nota fiscal.` : `Pagamento #${p.numero}: ${NOME_ACAO[acao].toLowerCase()} registrado.`);
      aoFechar();
    } catch (x) { setErro((x as Error).message); setSalvando(false); }
  }
  return (
    <Modal largura={540} aoFechar={aoFechar} titulo={pagar ? `Confirmar pagamento #${p.numero}` : `${NOME_ACAO[acao]} · pagamento #${p.numero}`}
      rodape={<><button className="btn btn-sec" onClick={aoFechar}>{pagar ? "Deixar pendente" : "Cancelar"}</button>
        <button className={`btn ${acao === "recusar" ? "btn-perigo" : "btn-pri"}${pagar ? " btn-pagar" : ""}`} disabled={salvando || (pagar && !pronto)} onClick={confirmar}>
          {salvando ? "Salvando…" : pagar ? "✓ Confirmar pagamento" : NOME_ACAO[acao]}</button></>}>
      <div className="pg-conf">
        <div><span className="sub">Prestador</span><strong>{p.prestador_nome}</strong></div>
        <div><span className="sub">Valor</span><strong className="pg-conf-valor">{p.valor > 0 ? moeda(p.valor) : "com a nota fiscal"}</strong></div>
        <div><span className="sub">Placa · O.S.</span><strong className="mono">{formatarPlaca(p.placa)}{os ? ` · #${os}` : ""}</strong></div>
        <div><span className="sub">Forma</span><strong>{p.faturado ? `Faturado${p.dias_faturado ? ` ${p.dias_faturado} dias` : ""}${p.vencimento ? ` · vence ${data(p.vencimento)}` : ""}` : `PIX ${p.pix_tipo ? NOME_PIX[p.pix_tipo] : ""}: ${p.pix_chave}`}</strong></div>
      </div>
      {pagar && <>
        <div className={`campo pg-doc${temComp ? " ok" : ""}`} data-doc="comprovante">
          <span className="campo-rotulo">Comprovante de pagamento *{ja.some((a) => a.documento === "comprovante") && " · já anexado"}</span>
          <SeletorArquivos arquivos={comprovante} aoMudar={setComprovante} rotulo="📎 Anexar comprovante" />
        </div>
        <div className={`campo pg-doc${temNota ? " ok" : ""}`} data-doc="nota_fiscal">
          <span className="campo-rotulo">Nota fiscal *{ja.some((a) => a.documento === "nota_fiscal") && " · já anexada"}</span>
          <SeletorArquivos arquivos={nota} aoMudar={setNota} rotulo="📎 Anexar nota fiscal" />
        </div>
        {semValor && <Campo rotulo="Valor pago (R$) *"><input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00 · como está na nota fiscal" /></Campo>}
        <Campo rotulo="Data do pagamento"><input type="date" value={pagoEm} max={hoje} onChange={(e) => setPagoEm(e.target.value || hoje)} /></Campo>
        <p className="sub">Sem comprovante e nota fiscal o pagamento fica <strong>pendente</strong>. Ao confirmar, fica registrado com seu nome ({eu.nome}), vira custo do chamado e entra na linha do tempo.</p>
      </>}
      <Campo rotulo={acao === "recusar" ? "Motivo da recusa *" : "Observação (opcional)"}>
        <textarea rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label={acao === "recusar" ? "Motivo da recusa" : "Observação da decisão"} />
      </Campo>
      {erro && <p className="erro-texto" role="alert">{erro}</p>}
    </Modal>
  );
}
