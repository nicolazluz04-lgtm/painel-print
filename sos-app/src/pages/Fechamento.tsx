// RELATÓRIO DE FECHAMENTO (supervisor e administrador): escolha o período e os filtros, veja os números e as sugestões do que fazer.
import { useMemo, useState } from "react";
import { useChamadosVisiveis, useSOS } from "../data/store";
import { prazosDe } from "../domain/campo";
import { formatarPlaca, nomeEtapa } from "../domain/regras";
import { copiarTexto } from "../domain/mensagens";
import { calcularFechamento, fmtMin, fmtPct, textoFechamento, type FiltrosFechamento, type Linha } from "../lib/fechamento";
import { fmtH, metasDe } from "../lib/kpis";
import { dataHora } from "../lib/formato";
import { Vazio } from "../components/ui";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function Fechamento() {
  const { dados, avisar } = useSOS();
  const visiveis = useChamadosVisiveis();
  const hoje = new Date();
  const [f, setF] = useState<FiltrosFechamento>(() => ({ de: iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1)), ate: iso(hoje), filial: "", atendente: "", placa: "", ocorrencia: "" }));
  const mudar = (p: Partial<FiltrosFechamento>) => setF((a) => ({ ...a, ...p }));
  const r = useMemo(() => calcularFechamento(dados, f, metasDe(dados.config), prazosDe(dados.config), visiveis), [dados, f, visiveis]);
  const atalho = (dias: number | "mes" | "mesPassado") => {
    const d = new Date();
    if (dias === "mes") return mudar({ de: iso(new Date(d.getFullYear(), d.getMonth(), 1)), ate: iso(d) });
    if (dias === "mesPassado") return mudar({ de: iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)), ate: iso(new Date(d.getFullYear(), d.getMonth(), 0)) });
    mudar({ de: iso(new Date(d.getTime() - (dias - 1) * 86_400_000)), ate: iso(d) });
  };
  const rotulo = [dados.filiais.find((x) => x.id === f.filial)?.nome, dados.usuarios.find((x) => x.id === f.atendente)?.nome, f.placa, dados.tipos_ocorrencia.find((x) => x.id === f.ocorrencia)?.nome].filter(Boolean).join(" · ");
  const validos = r.chamados.length - r.cancelados;

  return (
    <div className="pagina fechamento">
      <div className="pagina-topo">
        <h1>Relatório de fechamento</h1>
        <span className="espaco" />
        <button className="btn btn-sec" onClick={async () => { await copiarTexto(textoFechamento(r, f, rotulo)); avisar("ok", "Resumo do fechamento copiado."); }}>📋 Copiar resumo</button>
        <button className="btn btn-pri" onClick={() => window.print()}>🖨 Imprimir / PDF</button>
      </div>

      <section className="fc-filtros" aria-label="Filtros do fechamento">
        <label className="campo"><span className="campo-rotulo">De</span><input type="date" aria-label="De" value={f.de} max={f.ate} onChange={(e) => e.target.value && mudar({ de: e.target.value })} /></label>
        <label className="campo"><span className="campo-rotulo">Até</span><input type="date" aria-label="Até" value={f.ate} min={f.de} onChange={(e) => e.target.value && mudar({ ate: e.target.value })} /></label>
        <span className="fc-atalhos">
          <button className="seg" onClick={() => atalho(1)}>Hoje</button><button className="seg" onClick={() => atalho(7)}>7 dias</button>
          <button className="seg" onClick={() => atalho("mes")}>Este mês</button><button className="seg" onClick={() => atalho("mesPassado")}>Mês passado</button>
        </span>
        <select aria-label="Filial" value={f.filial} onChange={(e) => mudar({ filial: e.target.value })}><option value="">Todas as filiais</option>{dados.filiais.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
        <select aria-label="Atendente" value={f.atendente} onChange={(e) => mudar({ atendente: e.target.value })}><option value="">Todos os atendentes</option>
          {dados.usuarios.filter((u) => u.atendente).map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}<option value="_sem">Sem responsável</option></select>
        <select aria-label="Tipo de ocorrência" value={f.ocorrencia} onChange={(e) => mudar({ ocorrencia: e.target.value })}><option value="">Todas as ocorrências</option>{dados.tipos_ocorrencia.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
        <input type="search" aria-label="Placa" placeholder="Placa" value={f.placa} onChange={(e) => mudar({ placa: e.target.value.toUpperCase() })} />
      </section>
      <p className="fc-imprime-filtros">Período {f.de.split("-").reverse().join("/")} a {f.ate.split("-").reverse().join("/")}{rotulo ? ` · ${rotulo}` : ""} · gerado em {dataHora(new Date().toISOString())}</p>

      <section className="fc-kpis" aria-label="Resumo">
        <Kpi rot="Chamados" v={String(validos)} sub={`${r.cancelados} cancelado(s)`} />
        <Kpi rot="Liberados" v={String(r.liberados)} sub={`${r.abertos} em aberto`} />
        <Kpi rot="Tempo médio até liberar" v={fmtH(r.mediaLiberarH)} sub={`meta ${fmtH(metasDe(dados.config).liberar_h)}`} />
        <Kpi rot="Liberados no prazo" v={fmtPct(r.noPrazoPct)} sub={`meta ${metasDe(dados.config).sla_pct}%`} cor={r.noPrazoPct == null ? "" : r.noPrazoPct >= metasDe(dados.config).sla_pct ? "verde" : "vermelho"} />
        <Kpi rot="Carros recorrentes" v={String(r.recorrentes.length)} sub={`${r.retrabalhos} possível(is) retrabalho(s)`} cor={r.retrabalhos ? "vermelho" : ""} />
        <Kpi rot="Parados por peça" v={String(r.comPeca)} sub={r.comPeca ? `média ${fmtMin(r.pecaMediaMin)}` : "nenhum"} />
      </section>

      <div className="fc-grade">
        <section className="bloco fc-sugestoes" aria-label="O que fazer">
          <h2>O que fazer · sugestões automáticas</h2>
          <ol>{r.sugestoes.map((s) => <li key={s.titulo} className={`sug sug-${s.nivel}`}><strong>{s.titulo}</strong><span>{s.texto}</span></li>)}</ol>
          <small className="sub">Calculadas pelo painel a partir dos dados do período (regras de prazo, recorrência e ocorrências). Nada é enviado para fora.</small>
        </section>
        <section className="bloco" aria-label="Tempo por trecho">
          <h2>Onde o tempo foi gasto</h2>
          <table className="tabela"><thead><tr><th>Trecho</th><th>Média</th><th>Prazo</th><th>Acima do prazo</th></tr></thead>
            <tbody>{r.trechos.map((t) => <tr key={t.nome} className={t.mediaMin != null && t.mediaMin > t.prazo ? "fc-ruim" : ""}><td>{t.nome}</td><td>{fmtMin(t.mediaMin)}</td><td>{fmtMin(t.prazo)}</td><td>{fmtPct(t.acimaPct)}</td></tr>)}
              <tr><td>Aguardando peça/terceiro</td><td>{fmtMin(r.pecaMediaMin)}</td><td>—</td><td>{r.comPeca} chamado(s)</td></tr></tbody></table>
        </section>
      </div>

      <div className="fc-grade">
        <Tabela titulo="Por filial" linhas={r.porFilial} />
        <Tabela titulo="Por atendente" linhas={r.porAtendente} />
      </div>
      <div className="fc-grade">
        <section className="bloco"><h2>Por tipo de ocorrência</h2>
          {r.porOcorrencia.length ? <table className="tabela"><thead><tr><th>Ocorrência</th><th>Chamados</th><th>%</th></tr></thead>
            <tbody>{r.porOcorrencia.map((o) => <tr key={o.nome}><td>{o.nome}</td><td>{o.qtd}</td><td>{Math.round(o.pct)}%</td></tr>)}</tbody></table> : <Vazio>Sem dados.</Vazio>}
        </section>
        <section className="bloco"><h2>Carros recorrentes</h2>
          {r.recorrentes.length ? <table className="tabela"><thead><tr><th>Placa</th><th>Nível</th><th>Por quê</th><th>O que fazer</th></tr></thead>
            <tbody>{r.recorrentes.slice(0, 15).map((x) => <tr key={x.placa}><td className="mono">{formatarPlaca(x.placa)}</td><td><span className={`cv-rec rec-${x.nivel}`}>{x.nivel === "alta" ? "Alta" : "Média"}</span></td><td>{x.resumo}</td><td>{x.recomendacao}</td></tr>)}</tbody></table>
            : <Vazio>Nenhum carro recorrente no período.</Vazio>}
        </section>
      </div>

      <section className="bloco"><h2>Chamados do período ({r.chamados.length})</h2>
        {r.chamados.length ? <table className="tabela fc-lista"><thead><tr><th>O.S.</th><th>Abertura</th><th>Placa</th><th>Filial</th><th>Ocorrência</th><th>Atendente</th><th>Situação</th><th>Até liberar</th></tr></thead>
          <tbody>{r.chamados.slice(0, 300).map((c) => (
            <tr key={c.id}><td><a href={`#/chamados/${c.id}`}>#{c.numero}</a></td><td>{dataHora(c.aberto_em)}</td><td className="mono">{formatarPlaca(c.placa)}</td>
              <td>{dados.filiais.find((x) => x.id === c.filial_id)?.nome ?? "—"}</td><td>{dados.tipos_ocorrencia.find((x) => x.id === c.tipo_ocorrencia_id)?.nome ?? "—"}</td>
              <td>{dados.usuarios.find((x) => x.id === c.atendente_id)?.nome ?? "—"}</td><td>{nomeEtapa(c.etapa)}</td>
              <td>{c.liberado_em ? fmtH((Date.parse(c.liberado_em) - Date.parse(c.aberto_em)) / 3_600_000) : "—"}</td></tr>
          ))}</tbody></table> : <Vazio>Nenhum chamado com estes filtros.</Vazio>}
        {r.chamados.length > 300 && <p className="sub">Mostrando os 300 mais recentes.</p>}
      </section>
    </div>
  );
}

function Kpi({ rot, v, sub, cor = "" }: { rot: string; v: string; sub: string; cor?: string }) {
  return <div className={`fc-kpi ${cor}`}><span>{rot}</span><strong>{v}</strong><small>{sub}</small></div>;
}
function Tabela({ titulo, linhas }: { titulo: string; linhas: Linha[] }) {
  return (
    <section className="bloco"><h2>{titulo}</h2>
      {linhas.length ? <table className="tabela"><thead><tr><th>Nome</th><th>Chamados</th><th>Liberados</th><th>Em aberto</th><th>Média até liberar</th><th>No prazo</th></tr></thead>
        <tbody>{linhas.map((l) => <tr key={l.id}><td>{l.nome}</td><td>{l.qtd}</td><td>{l.liberados}</td><td>{l.abertos}</td><td>{fmtH(l.mediaH)}</td><td>{fmtPct(l.noPrazoPct)}</td></tr>)}</tbody></table> : <Vazio>Sem dados.</Vazio>}
    </section>
  );
}
