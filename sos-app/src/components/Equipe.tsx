// Disponibilidade da equipe (Disponível / Em deslocamento / No local / Aguardando peça) com o local do chamado atual,
// e a lista de "Compras / Almoxarifado": tudo que está parado aguardando peça ou terceiro.
import type { Usuario } from "../domain/tipos";
import type { ChamadoVisao } from "../lib/visao";
import { formatarPlaca } from "../domain/regras";
import { formatarDuracao } from "../domain/alertas";

export type EstadoEquipe = "disponivel" | "deslocamento" | "atendimento" | "peca";
export const NOME_ESTADO: Record<EstadoEquipe, string> = { disponivel: "Disponível", deslocamento: "Em deslocamento", atendimento: "Em atendimento", peca: "Aguardando peça" };

export function estadoDaEquipe(atendentes: Usuario[], visao: ChamadoVisao[]) {
  const ativos = visao.filter((v) => v.c.etapa !== "encerrado" && v.c.etapa !== "cancelado" && v.c.etapa !== "liberado");
  const ordem: EstadoEquipe[] = ["deslocamento", "atendimento", "peca"];
  return atendentes.map((u) => {
    const meus = ativos.filter((v) => v.c.atendente_id === u.id);
    const est = (v: ChamadoVisao): EstadoEquipe => v.c.etapa === "aguardando" ? "peca" : v.marcos.fase === 1 ? "deslocamento" : v.marcos.fase >= 2 ? "atendimento" : "disponivel";
    const atual = [...meus].sort((a, b) => ordem.indexOf(est(a)) - ordem.indexOf(est(b)) || (b.marcos.em[b.marcos.fase] ?? 0) - (a.marcos.em[a.marcos.fase] ?? 0)).find((v) => est(v) !== "disponivel");
    const estado = atual ? est(atual) : "disponivel";
    return { u, estado, atual, fila: meus.length, peca: meus.filter((v) => v.c.etapa === "aguardando").length, local: atual ? (atual.c.local_descricao || atual.filial?.nome || "—") : "" };
  });
}

export function FaixaEquipe({ atendentes, visao, aoAbrir }: { atendentes: Usuario[]; visao: ChamadoVisao[]; aoAbrir: (id: string) => void }) {
  const lista = estadoDaEquipe(atendentes, visao);
  const cont = (e: EstadoEquipe) => (e === "peca" ? lista.filter((x) => x.peca > 0).length : lista.filter((x) => x.estado === e).length);
  return (
    <section className="equipe" aria-label="Disponibilidade da equipe">
      <div className="secao-topo"><h2>Equipe agora</h2>
        <span className="equipe-resumo">{(Object.keys(NOME_ESTADO) as EstadoEquipe[]).map((e) => <span key={e} className={`eq-tag eq-${e}`}>{NOME_ESTADO[e]} <b>{cont(e)}</b></span>)}</span>
      </div>
      <div className="equipe-lista">
        {lista.map(({ u, estado, atual, fila, peca, local }) => (
          <button key={u.id} type="button" className={`eq-card eq-${estado}`} style={{ "--cor-atendente": u.cor } as React.CSSProperties} disabled={!atual}
            onClick={() => atual && aoAbrir(atual.c.id)} title={atual ? `Abrir a OS #${atual.c.numero}` : `${u.nome} está livre`} data-estado={estado}>
            <span className="eq-nome"><i style={{ background: u.cor }} />{u.nome}</span>
            <span className="eq-estado">{NOME_ESTADO[estado]}{peca > 0 && estado !== "peca" && <em className="eq-mais-peca"> · {peca} aguard. peça</em>}</span>
            <span className="eq-local">{atual ? <><span className="mono">{formatarPlaca(atual.c.placa)}</span> · {local}</> : fila ? `${fila} na fila, sem saída` : "Livre para o próximo"}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function PainelCompras({ visao, agora, aoAbrir }: { visao: ChamadoVisao[]; agora: Date; aoAbrir: (id: string) => void }) {
  const itens = visao.filter((v) => v.pedido).sort((a, b) => a.pedido!.desde.localeCompare(b.pedido!.desde));
  if (!itens.length) return null;
  return (
    <section className="compras" aria-label="Compras e almoxarifado">
      <div className="secao-topo"><h2>⏸ Compras / Almoxarifado ({itens.length})</h2><small>Prazo do reparo pausado enquanto espera</small></div>
      <ul>
        {itens.map((v) => (
          <li key={v.c.id}><button type="button" onClick={() => aoAbrir(v.c.id)}>
            <span className="mono">{formatarPlaca(v.c.placa)}</span>
            <strong>{v.pedido!.texto}</strong>
            <span>{v.filial?.nome} · {v.atendente?.nome ?? "sem responsável"} · há {formatarDuracao(Math.round((agora.getTime() - Date.parse(v.pedido!.desde)) / 60000))}</span>
          </button></li>
        ))}
      </ul>
    </section>
  );
}
