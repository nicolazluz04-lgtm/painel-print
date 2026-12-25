// Mensagens prontas por etapa: lista das últimas atualizações (Sugestões automáticas) e janela para copiar/abrir no WhatsApp.
import { useState } from "react";
import { useSOS } from "../data/store";
import { copiarTexto, linkWhatsApp, mensagemDaAtualizacao, type MensagemEtapa } from "../domain/mensagens";
import { prazosDe } from "../domain/campo";
import { formatarPlaca } from "../domain/regras";
import type { Atualizacao, Chamado, Dados } from "../domain/tipos";
import { Modal } from "./ui";

export interface ItemMensagem { a: Atualizacao; c: Chamado; m: MensagemEtapa }

export function mensagemDe(a: Atualizacao, c: Chamado, d: Dados) {
  return mensagemDaAtualizacao(a, c, {
    filial: d.filiais.find((f) => f.id === c.filial_id)?.nome,
    ocorrencia: d.tipos_ocorrencia.find((t) => t.id === c.tipo_ocorrencia_id)?.nome,
    atendente: d.usuarios.find((u) => u.id === (a.atendente_id ?? c.atendente_id))?.nome,
    deslocamentoMin: prazosDe(d.config).deslocamento_min,
  });
}

/** Mensagens das atualizações de etapa dos chamados visíveis nas últimas `horas` (mais recentes primeiro). */
export function mensagensRecentes(d: Dados, chamados: Chamado[], agora: number, horas = 24): ItemMensagem[] {
  const porId = new Map(chamados.map((c) => [c.id, c]));
  return d.atualizacoes
    .filter((a) => (a.tipo === "etapa" || (a.tipo === "atribuicao" && a.atendente_id)) && porId.has(a.chamado_id) && agora - Date.parse(a.criado_em) <= horas * 3_600_000)
    .sort((x, y) => y.criado_em.localeCompare(x.criado_em))
    .map((a) => { const c = porId.get(a.chamado_id)!; const m = mensagemDe(a, c, d); return m ? { a, c, m } : null; })
    .filter((x): x is ItemMensagem => !!x);
}

export function BotoesMensagem({ texto, telefone, rotuloCopiar = "Copiar" }: { texto: string; telefone?: string; rotuloCopiar?: string }) {
  const { avisar } = useSOS();
  return (
    <span className="msg-botoes">
      <button type="button" className="btn btn-sec btn-mini" onClick={async (e) => { e.stopPropagation(); await copiarTexto(texto); avisar("ok", "Mensagem copiada: cole no WhatsApp."); }}>📋 {rotuloCopiar}</button>
      <a className="btn btn-sec btn-mini" href={linkWhatsApp(texto, telefone)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>WhatsApp ↗</a>
    </span>
  );
}

export function ListaMensagens({ itens }: { itens: ItemMensagem[] }) {
  const [aberta, setAberta] = useState<string | null>(null);
  if (!itens.length) return <p className="sub">Nenhuma mudança de etapa nas últimas 24 horas.</p>;
  return (
    <ul className="msg-lista">
      {itens.map(({ a, c, m }) => (
        <li key={a.id} className={`msg-item${aberta === a.id ? " aberta" : ""}`} data-etapa={a.etapa ?? a.tipo}>
          <button type="button" className="msg-cab" onClick={() => setAberta(aberta === a.id ? null : a.id)} aria-expanded={aberta === a.id}>
            <span className="msg-icone" aria-hidden>{m.icone}</span>
            <span className="msg-titulo"><strong>{m.titulo}</strong><small><span className="mono">{formatarPlaca(c.placa)}</span> · {new Date(a.criado_em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · {a.usuario_nome}</small></span>
          </button>
          {aberta === a.id && <pre className="whats-previa">{m.texto}</pre>}
          <BotoesMensagem texto={m.texto} telefone={c.motorista_telefone} />
        </li>
      ))}
    </ul>
  );
}

/** Janela com a mensagem de uma etapa (linha do tempo do chamado). */
export function ModalMensagem({ item, aoFechar }: { item: ItemMensagem; aoFechar: () => void }) {
  return (
    <Modal largura={480} aoFechar={aoFechar} titulo={<>{item.m.icone} {item.m.titulo} · <span className="mono">{formatarPlaca(item.c.placa)}</span></>}
      rodape={<BotoesMensagem texto={item.m.texto} telefone={item.c.motorista_telefone} rotuloCopiar="Copiar mensagem" />}>
      <pre className="whats-previa" aria-label="Mensagem pronta">{item.m.texto}</pre>
      <p className="sub">Nada é enviado sozinho: você copia ou abre o WhatsApp e escolhe para quem mandar.</p>
    </Modal>
  );
}
