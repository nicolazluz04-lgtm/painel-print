// ADICIONAR ATUALIZAÇÃO (item 8): mudança de etapa, andamento, justificativa de espera, observação,
// troca de responsável e correção. Cada tipo diz na tela se zera ou não o relógio de inatividade.
import { useState } from "react";
import { ETAPAS, type Atualizacao, type Chamado, type Etapa, type TipoAtualizacao } from "../domain/tipos";
import { nomeEtapa, ordemEtapa } from "../domain/regras";
import { podeAtribuir, podeAtualizarChamado } from "../domain/permissoes";
import { useSOS } from "../data/store";
import { paraInputDataHora } from "../lib/formato";
import { minhaLocalizacao } from "../lib/geo";
import { Campo, Modal, SeletorArquivos } from "./ui";
import { CamposPagamento } from "./CamposPagamento";
import { erroFormaPagamento, FORMA_VAZIA, textoFormaPagamento } from "../domain/liberacao";

const TIPOS: { id: TipoAtualizacao; nome: string; zera: string }[] = [
  { id: "etapa", nome: "Mudança de etapa", zera: "Zera o relógio de inatividade." },
  { id: "operacional", nome: "Andamento do serviço", zera: "Atualização operacional válida: zera o relógio." },
  { id: "justificativa", nome: "Justificativa de espera", zera: "Suspende o relógio até o prazo informado (conforme configuração)." },
  { id: "atribuicao", nome: "Trocar responsável", zera: "Administrativo: não zera o relógio (exceto a primeira atribuição, que muda o status)." },
  { id: "observacao", nome: "Observação administrativa", zera: "NÃO zera o relógio de inatividade." },
];

export function ModalAtualizacao({ chamado, corrige, aoFechar }: { chamado: Chamado; corrige?: Atualizacao | null; aoFechar: () => void }) {
  const { eu, dados, registrar, avisar } = useSOS();
  const podeOperar = podeAtualizarChamado(eu, chamado);
  const disponiveis = corrige ? [] : TIPOS.filter((t) =>
    t.id === "observacao" || (t.id === "atribuicao" ? podeAtribuir(eu, chamado, eu.id) : podeOperar));
  const fechado = chamado.etapa === "encerrado" || chamado.etapa === "cancelado";
  const [tipo, setTipo] = useState<TipoAtualizacao>(corrige ? "correcao" : fechado ? "observacao" : disponiveis[0]?.id ?? "observacao");
  const proxima = ETAPAS.find((e) => ordemEtapa(e.id) > ordemEtapa(chamado.etapa) && e.id !== "responsavel_atribuido")?.id ?? "";
  const [etapa, setEtapa] = useState<Etapa | "">(proxima);
  const [descricao, setDescricao] = useState("");
  const [atendente, setAtendente] = useState(eu.perfil === "equipe" ? eu.id : chamado.atendente_id ?? "");
  const [esperaAte, setEsperaAte] = useState(() => paraInputDataHora(new Date(Date.now() + 60 * 60_000)));
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [pag, setPag] = useState(FORMA_VAZIA);
  const liberando = tipo === "etapa" && etapa === "liberado";

  async function salvar() {
    setErro("");
    const falta = liberando ? erroFormaPagamento(pag) : null;
    if (falta) { setErro(falta); return; }
    setEnviando(true);
    try {
      await registrar(chamado, {
        tipo, descricao: liberando ? [textoFormaPagamento(pag), descricao.trim()].filter(Boolean).join(" · ") : descricao.trim(), etapa: tipo === "etapa" ? (etapa as Etapa) : null, lat: pos?.lat ?? null, lng: pos?.lng ?? null,
        corrige_id: corrige?.id ?? null, espera_ate: tipo === "justificativa" ? new Date(esperaAte).toISOString() : null,
        atendente_id: tipo === "atribuicao" ? atendente || null : null,
      }, arquivos);
      avisar("ok", "Atualização registrada.");
      aoFechar();
    } catch (e) { setErro((e as Error).message); } finally { setEnviando(false); }
  }

  const info = TIPOS.find((t) => t.id === tipo);
  const etapasPossiveis = [...ETAPAS.filter((e) => e.id !== "aberto" && e.id !== chamado.etapa && e.id !== "responsavel_atribuido"), { id: "cancelado" as const, nome: "Cancelar chamado" }];
  return (
    <Modal titulo={corrige ? "Registrar correção" : `Adicionar atualização · #${chamado.numero}`} aoFechar={aoFechar}
      rodape={<><button className="btn btn-sec" onClick={aoFechar}>Cancelar</button><button className="btn btn-pri" disabled={enviando} onClick={salvar}>{enviando ? "Salvando…" : "Registrar"}</button></>}>
      {corrige ? (
        <div className="nota-info">Corrigindo o registro de {new Date(corrige.criado_em).toLocaleString("pt-BR")} ({corrige.usuario_nome}): <em>“{corrige.descricao}”</em>.
          O registro original continua no histórico; a correção fica ligada a ele e vai para a auditoria.</div>
      ) : (
        <div className="tipos-atualizacao" role="radiogroup" aria-label="Tipo de atualização">
          {disponiveis.filter((t) => !fechado || t.id === "observacao").map((t) => (
            <button key={t.id} type="button" role="radio" aria-checked={tipo === t.id} className={tipo === t.id ? "ativo" : ""} onClick={() => setTipo(t.id)}>{t.nome}</button>
          ))}
        </div>
      )}
      {info && <p className={`dica-relogio ${tipo === "observacao" || tipo === "atribuicao" ? "nao-zera" : "zera"}`}>{info.zera}</p>}
      <div className="form-grade compacta">
        {tipo === "etapa" && (
          <Campo rotulo="Nova etapa"><select value={etapa} onChange={(e) => setEtapa(e.target.value as Etapa)}>
            {etapasPossiveis.map((e) => <option key={e.id} value={e.id}>{e.nome}{ordemEtapa(e.id) < ordemEtapa(chamado.etapa) ? " (voltar)" : ""}</option>)}</select>
            <small className="campo-dica">Etapa atual: {nomeEtapa(chamado.etapa)}</small></Campo>
        )}
        {liberando && <div className="largo"><CamposPagamento f={pag} mudar={(p) => { setErro(""); setPag((a) => ({ ...a, ...p })); }} /></div>}
        {tipo === "atribuicao" && (
          <Campo rotulo="Responsável"><select value={atendente} onChange={(e) => setAtendente(e.target.value)}>
            {eu.perfil !== "filial" && <option value="">Sem responsável</option>}
            {dados.usuarios.filter((u) => u.atendente && u.ativo && eu.perfil !== "filial").map((u) => <option key={u.id} value={u.id}>● {u.nome}</option>)}</select>
            <small className="campo-dica">O contorno do card muda para a cor do novo responsável.</small></Campo>
        )}
        {tipo === "justificativa" && (
          <Campo rotulo="Espera justificada até" dica={`Máximo permitido: ${dados.config.justificativa_max_min} min a partir de agora.`}>
            <input type="datetime-local" value={esperaAte} onChange={(e) => setEsperaAte(e.target.value)} /></Campo>
        )}
        <Campo rotulo={tipo === "justificativa" ? "Motivo da espera *" : tipo === "atribuicao" ? "Observação (opcional)" : "Descrição *"} largo>
          <textarea rows={3} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder={tipo === "etapa" ? "O que aconteceu nesta etapa" : ""} /></Campo>
        {tipo !== "observacao" && tipo !== "correcao" && (
          <div className="linha-gps">
            <button type="button" className="btn btn-sec" onClick={async () => { try { setPos(await minhaLocalizacao()); } catch (e) { avisar("erro", (e as Error).message); } }}>⌖ Anexar minha localização</button>
            {pos && <small>{pos.lat}, {pos.lng} <button type="button" className="btn-link" onClick={() => setPos(null)}>remover</button></small>}
          </div>
        )}
        <div className="largo"><SeletorArquivos arquivos={arquivos} aoMudar={setArquivos} /></div>
      </div>
      {erro && <p className="erro-texto" role="alert">{erro}</p>}
    </Modal>
  );
}
