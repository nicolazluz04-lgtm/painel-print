// Solicitação de pagamento ao prestador (aberta no card ou no atendimento quando o veículo é liberado)
// e decisão do supervisor/analista financeiro.
import { useState } from "react";
import { NOME_ACAO, NOME_PIX, NOME_STATUS_PAGAMENTO, validarPagamento, type AcaoPagamento, type NovoPagamento } from "../domain/financeiro";
import { formatarPlaca } from "../domain/regras";
import type { Chamado, Pagamento, TipoPix } from "../domain/tipos";
import { useSOS } from "../data/store";
import { moeda } from "../lib/formato";
import { Campo, Modal, SeletorArquivos } from "./ui";

export function lerValor(t: string) { return Number(t.replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); }

export function ModalSolicitarPagamento({ c, aoFechar }: { c: Chamado; aoFechar: () => void }) {
  const { dados, eu, solicitarPagamento, avisar } = useSOS();
  const [f, setF] = useState({
    prestador_nome: "", prestador_documento: "", prestador_telefone: "", servico: "", valor: "", categoria_id: dados.categorias_despesa[0]?.id ?? "",
    faturado: false, pix_tipo: "" as TipoPix | "", pix_chave: "", vencimento: "", nota_fiscal: "", pedido_compra: "", observacao: "",
  });
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const set = (x: Partial<typeof f>) => setF((a) => ({ ...a, ...x }));
  const tipo = dados.tipos_veiculo.find((t) => t.id === c.tipo_veiculo_id);
  const filial = dados.filiais.find((x) => x.id === c.filial_id);
  const anteriores = dados.pagamentos.filter((p) => p.chamado_id === c.id);

  async function enviar() {
    const p: NovoPagamento = {
      prestador_nome: f.prestador_nome.trim(), prestador_documento: f.prestador_documento.trim(), prestador_telefone: f.prestador_telefone.trim(),
      servico: f.servico.trim(), valor: lerValor(f.valor), categoria_id: f.categoria_id || null, faturado: f.faturado,
      pix_tipo: f.faturado ? null : (f.pix_tipo || null), pix_chave: f.faturado ? "" : f.pix_chave.trim(), vencimento: f.faturado ? f.vencimento || null : null,
      nota_fiscal: f.nota_fiscal.trim(), pedido_compra: f.pedido_compra.trim(), observacao: f.observacao.trim(),
    };
    const e = validarPagamento(p);
    if (e) return setErro(e);
    setErro(""); setSalvando(true);
    try {
      const novo = await solicitarPagamento(c, p, arquivos);
      avisar("ok", `Solicitação de pagamento #${novo.numero} enviada ao financeiro.`);
      aoFechar();
    } catch (x) { setErro((x as Error).message); setSalvando(false); }
  }

  return (
    <Modal largura={680} aoFechar={aoFechar} titulo={<>Solicitar pagamento · <span className="mono">{formatarPlaca(c.placa)}</span> <small className="sub">OS #{c.numero}</small></>}
      rodape={<><button className="btn btn-sec" onClick={aoFechar}>Cancelar</button><button className="btn btn-pri" disabled={salvando} onClick={enviar}>{salvando ? "Enviando…" : "Enviar ao financeiro"}</button></>}>
      <p className="sub pg-resumo">{tipo?.nome ?? "Veículo"} · {filial?.nome ?? "—"} · motorista {c.motorista_nome || "—"} · solicitado por <strong>{eu.nome}</strong></p>
      {anteriores.length > 0 && <p className="nota-alerta">Este chamado já tem {anteriores.length} solicitação(ões): {anteriores.map((p) => `#${p.numero} (${NOME_STATUS_PAGAMENTO[p.status]})`).join(", ")}.</p>}
      <div className="form-grade">
        <Campo rotulo="Prestador *"><input value={f.prestador_nome} onChange={(e) => set({ prestador_nome: e.target.value })} placeholder="Nome ou razão social" autoFocus /></Campo>
        <Campo rotulo="CPF / CNPJ"><input value={f.prestador_documento} onChange={(e) => set({ prestador_documento: e.target.value })} /></Campo>
        <Campo rotulo="Telefone do prestador"><input type="tel" value={f.prestador_telefone} onChange={(e) => set({ prestador_telefone: e.target.value })} /></Campo>
        <Campo rotulo="Categoria"><select value={f.categoria_id} onChange={(e) => set({ categoria_id: e.target.value })}>
          {dados.categorias_despesa.map((k) => <option key={k.id} value={k.id}>{k.nome}</option>)}</select></Campo>
        <Campo rotulo="Serviço prestado *" largo><input value={f.servico} onChange={(e) => set({ servico: e.target.value })} placeholder="Ex.: guincho até a oficina, troca de pneu…" /></Campo>
        <Campo rotulo="Valor a pagar (R$) *"><input inputMode="decimal" value={f.valor} onChange={(e) => set({ valor: e.target.value })} placeholder="0,00" /></Campo>
        <Campo rotulo="Pedido de compras (se tiver)"><input value={f.pedido_compra} onChange={(e) => set({ pedido_compra: e.target.value })} placeholder="Nº do pedido" /></Campo>
        <div className="campo largo">
          <span className="campo-rotulo">Forma de pagamento *</span>
          <div className="pg-forma" role="radiogroup">
            <label className={!f.faturado ? "ativo" : ""}><input type="radio" name="forma" checked={!f.faturado} onChange={() => set({ faturado: false })} /> Não faturado · pagar por PIX</label>
            <label className={f.faturado ? "ativo" : ""}><input type="radio" name="forma" checked={f.faturado} onChange={() => set({ faturado: true })} /> Faturado · boleto/nota com vencimento</label>
          </div>
        </div>
        {!f.faturado ? <>
          <Campo rotulo="Tipo da chave PIX *"><select value={f.pix_tipo} onChange={(e) => set({ pix_tipo: e.target.value as TipoPix })}>
            <option value="">Escolha…</option>{Object.entries(NOME_PIX).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
          <Campo rotulo="Chave PIX *"><input value={f.pix_chave} onChange={(e) => set({ pix_chave: e.target.value })} /></Campo>
        </> : <>
          <Campo rotulo="Vencimento *"><input type="date" value={f.vencimento} onChange={(e) => set({ vencimento: e.target.value })} /></Campo>
          <Campo rotulo="Nota fiscal / boleto"><input value={f.nota_fiscal} onChange={(e) => set({ nota_fiscal: e.target.value })} placeholder="Nº da NF" /></Campo>
        </>}
        <Campo rotulo="Observação para o financeiro" largo><textarea rows={2} value={f.observacao} onChange={(e) => set({ observacao: e.target.value })} /></Campo>
        <div className="campo largo"><span className="campo-rotulo">Nota, boleto, orçamento ou fotos</span><SeletorArquivos arquivos={arquivos} aoMudar={setArquivos} /></div>
      </div>
      {erro && <p className="erro-texto" role="alert">{erro}</p>}
    </Modal>
  );
}

export function ModalDecisao({ p, acao, aoFechar }: { p: Pagamento; acao: AcaoPagamento; aoFechar: () => void }) {
  const { decidirPagamento, avisar, eu, dados } = useSOS();
  const os = dados.chamados.find((c) => c.id === p.chamado_id)?.numero;
  const hoje = new Date().toISOString().slice(0, 10);
  const [motivo, setMotivo] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [pagoEm, setPagoEm] = useState(hoje);
  const [confirmo, setConfirmo] = useState(false);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const pagar = acao === "pagar";
  async function confirmar() {
    if (pagar && !confirmo) return setErro("Marque a confirmação de que o pagamento foi feito.");
    setSalvando(true); setErro("");
    try {
      await decidirPagamento(p, acao, motivo, arquivos, pagar ? pagoEm : undefined);
      avisar("ok", pagar ? `Pagamento #${p.numero} confirmado como PAGO por ${eu.nome}.` : `Pagamento #${p.numero}: ${NOME_ACAO[acao].toLowerCase()} registrado.`);
      aoFechar();
    } catch (x) { setErro((x as Error).message); setSalvando(false); }
  }
  return (
    <Modal largura={500} aoFechar={aoFechar} titulo={pagar ? `Confirmar pagamento #${p.numero}` : `${NOME_ACAO[acao]} · pagamento #${p.numero}`}
      rodape={<><button className="btn btn-sec" onClick={aoFechar}>Cancelar</button>
        <button className={`btn ${acao === "recusar" ? "btn-perigo" : "btn-pri"}${pagar ? " btn-pagar" : ""}`} disabled={salvando || (pagar && !confirmo)} onClick={confirmar}>
          {salvando ? "Salvando…" : pagar ? "✓ OK, foi pago" : NOME_ACAO[acao]}</button></>}>
      <div className="pg-conf">
        <div><span className="sub">Prestador</span><strong>{p.prestador_nome}</strong></div>
        <div><span className="sub">Valor</span><strong className="pg-conf-valor">{moeda(p.valor)}</strong></div>
        <div><span className="sub">Placa · O.S.</span><strong className="mono">{formatarPlaca(p.placa)}{os ? ` · #${os}` : ""}</strong></div>
        <div><span className="sub">Forma</span><strong>{p.faturado ? `Faturado${p.nota_fiscal ? ` · ${p.nota_fiscal}` : ""}` : `PIX ${p.pix_tipo ? NOME_PIX[p.pix_tipo] : ""}: ${p.pix_chave}`}</strong></div>
      </div>
      {pagar && <>
        <Campo rotulo="Data do pagamento"><input type="date" value={pagoEm} max={hoje} onChange={(e) => setPagoEm(e.target.value || hoje)} /></Campo>
        <div className="campo"><span className="campo-rotulo">Comprovante (opcional)</span><SeletorArquivos arquivos={arquivos} aoMudar={setArquivos} /></div>
      </>}
      <Campo rotulo={acao === "recusar" ? "Motivo da recusa *" : "Observação (opcional)"}>
        <textarea rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label={acao === "recusar" ? "Motivo da recusa" : "Observação da decisão"} />
      </Campo>
      {pagar && (
        <label className="pg-confirmo">
          <input type="checkbox" checked={confirmo} onChange={(e) => setConfirmo(e.target.checked)} />
          <span>Confirmo que o pagamento de <strong>{moeda(p.valor)}</strong> para <strong>{p.prestador_nome}</strong> foi feito. Fica registrado com meu nome ({eu.nome}), vira custo do chamado e entra na linha do tempo.</span>
        </label>
      )}
      {erro && <p className="erro-texto" role="alert">{erro}</p>}
    </Modal>
  );
}
