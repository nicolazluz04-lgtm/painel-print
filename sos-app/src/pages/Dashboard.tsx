import { useCallback, useMemo, useState } from "react";
import { BarraFiltros } from "../components/BarraFiltros";
import { CardVeiculo } from "../components/CardVeiculo";
import { MapaOperacional } from "../components/MapaOperacional";
import { PainelMapa } from "../components/PainelMapa";
import { Bolinha, Vazio } from "../components/ui";
import { chamadoAberto, formatarPlaca } from "../domain/regras";
import { dataHora } from "../lib/formato";
import { useSOS } from "../data/store";
import { irPara } from "../lib/rota";
import { aplicarFiltros, COR_SEM_RESPONSAVEL, ordenarPorGravidade, useFiltros, useVisao, type ChamadoVisao, type Filtros } from "../lib/visao";

export function calcularIndicadores(lista: ChamadoVisao[]) {
  const abertos = lista.filter((v) => chamadoAberto(v.c));
  const ativos = abertos.filter((v) => v.situacao !== "liberado");
  return {
    abertos: abertos.length,
    emAtendimento: ativos.filter((v) => v.situacao === "em_atendimento" || v.situacao === "aguardando_peca").length,
    aguardando: ativos.filter((v) => v.situacao === "aguardando_atendimento").length,
    semAtualizacao: ativos.filter((v) => v.mon.nivel === "alerta" || v.mon.nivel === "critico").length,
    criticos: ativos.filter((v) => v.mon.nivel === "critico").length,
    liberados: lista.filter((v) => v.situacao === "liberado").length,
    finalizados: lista.filter((v) => v.situacao === "encerrado").length,
  };
}

export function Dashboard() {
  const { dados, eu } = useSOS();
  const visao = useVisao();
  const { f, mudar, limpar } = useFiltros("dashboard");
  const [sel, setSel] = useState<string | null>(null);

  // Indicadores respeitam filial, atendente, tipo, período e placa (não o status/alerta, que são os próprios cards).
  const base = useMemo(() => aplicarFiltros(visao, { ...f, situacao: "", nivel: "", todos: true }), [visao, f]);
  const k = calcularIndicadores(base);
  const lista = useMemo(() => aplicarFiltros(visao, f).sort(ordenarPorGravidade), [visao, f]);
  const selecionado = lista.find((v) => v.c.id === sel) ?? null;
  const aoSelecionar = useCallback((id: string | null) => setSel(id), []);

  const kpi = (rotulo: string, valor: number, filtro: Partial<Filtros>, classe = "") => {
    const ativo = Object.entries(filtro).every(([kk, vv]) => f[kk as keyof Filtros] === vv) && Object.keys(filtro).length > 0;
    return (
      <button className={`kpi ${classe}${ativo ? " ativo" : ""}`} onClick={() => mudar(ativo ? { situacao: "", nivel: "", todos: false } : { situacao: "", nivel: "", todos: false, ...filtro })}>
        <span className="kpi-valor">{valor}</span><span className="kpi-rotulo">{rotulo}</span>
      </button>
    );
  };

  const atendentes = dados.usuarios.filter((u) => u.atendente && u.ativo);
  const ativos = base.filter((v) => chamadoAberto(v.c) && v.situacao !== "liberado");
  const contar = (l: ChamadoVisao[]) => ({ total: l.length, criticos: l.filter((v) => v.mon.nivel === "critico").length });
  const porAtendente = [
    ...atendentes.map((u) => ({ id: u.id, nome: u.nome, cor: u.cor, ...contar(ativos.filter((v) => v.c.atendente_id === u.id)) })),
    { id: "_sem", nome: "Sem responsável", cor: COR_SEM_RESPONSAVEL, ...contar(ativos.filter((v) => !v.c.atendente_id)) },
  ].filter((x) => x.total > 0).sort((a, b) => b.total - a.total);
  const porFilial = dados.filiais.map((fi) => ({ id: fi.id, nome: fi.cidade || fi.nome, ...contar(ativos.filter((v) => v.c.filial_id === fi.id)) }))
    .filter((x) => x.total > 0).sort((a, b) => b.total - a.total);
  const maxAt = Math.max(1, ...porAtendente.map((x) => x.total));
  const maxFi = Math.max(1, ...porFilial.map((x) => x.total));
  // últimos reports apenas das placas que esta pessoa pode ver
  const porPlaca = new Map(visao.map((v) => [v.c.placa, v] as const));
  const ultimos = [...dados.reportes].filter((r) => porPlaca.has(r.placa)).sort((a, b) => b.criado_em.localeCompare(a.criado_em)).slice(0, 6)
    .map((r) => ({ r, v: (r.chamado_id ? visao.find((x) => x.c.id === r.chamado_id) : undefined) ?? porPlaca.get(r.placa) }));
  return (
    <div className="pagina dashboard">
      <div className="pagina-topo">
        <h1>Dashboard {eu.perfil === "filial" && <small>· {dados.filiais.find((x) => x.id === eu.filial_id)?.nome}</small>}</h1>
        <div className="legenda-atendentes" aria-label="Cores dos atendentes">
          {atendentes.map((u) => (
            <button key={u.id} className={`chip-atendente${f.atendente === u.id ? " ativo" : ""}`} style={{ borderColor: u.cor }} onClick={() => mudar({ atendente: f.atendente === u.id ? "" : u.id })}>
              <Bolinha cor={u.cor} />{u.nome}
            </button>
          ))}
          <button className={`chip-atendente${f.atendente === "_sem" ? " ativo" : ""}`} style={{ borderColor: COR_SEM_RESPONSAVEL, borderStyle: "dashed" }} onClick={() => mudar({ atendente: f.atendente === "_sem" ? "" : "_sem" })}>
            <Bolinha cor={COR_SEM_RESPONSAVEL} />Sem responsável
          </button>
        </div>
      </div>

      <section className="kpis" aria-label="Indicadores">
        {kpi("Chamados abertos", k.abertos, {})}
        {kpi("Em atendimento", k.emAtendimento, { situacao: "em_atendimento" })}
        {kpi("Aguardando atendimento", k.aguardando, { situacao: "aguardando_atendimento" })}
        {kpi("Sem atualização", k.semAtualizacao, { nivel: "alerta" }, "kpi-alerta")}
        {kpi("Críticos", k.criticos, { nivel: "critico" }, "kpi-critico")}
        {kpi("Liberados", k.liberados, { situacao: "liberado" }, "kpi-ok")}
        {kpi("Finalizados", k.finalizados, { situacao: "encerrado" })}
      </section>

      <BarraFiltros f={f} mudar={mudar} limpar={limpar} />

      <div className="dash-painel">
        <section className="dash-mapa bloco-mapa" aria-label="Mapa operacional">
          <div className="secao-topo"><h2>Mapa operacional</h2><a href="#/mapa" className="btn btn-link">Tela cheia →</a></div>
          {lista.some((v) => v.posicao?.fonte === "demo") && <p className="nota-demo">Posições fictícias de demonstração.</p>}
          <div className="dash-mapa-area">
            <MapaOperacional itens={lista.filter((v) => v.situacao !== "encerrado")} selecionado={sel} aoSelecionar={aoSelecionar} altura="100%" />
            {selecionado && <PainelMapa v={selecionado} aoFechar={() => setSel(null)} />}
          </div>
        </section>
        <aside className="dash-info" aria-label="Informações">
          <section className="info-bloco">
            <h2>Por atendente</h2>
            <ul className="info-barras">
              {porAtendente.map((x) => (
                <li key={x.id}>
                  <button className="info-linha" onClick={() => mudar({ atendente: f.atendente === x.id ? "" : x.id })}>
                    <span className="info-nome"><Bolinha cor={x.cor} />{x.nome}</span>
                    <span className="info-barra"><span style={{ width: `${(x.total / maxAt) * 100}%`, background: x.cor }} /></span>
                    <span className="info-num">{x.total}{x.criticos > 0 && <em title={`${x.criticos} crítico(s)`}>{x.criticos} crít.</em>}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <section className="info-bloco">
            <h2>Por filial</h2>
            <ul className="info-barras">
              {porFilial.map((x) => (
                <li key={x.id}>
                  <button className="info-linha" onClick={() => mudar({ filial: f.filial === x.id ? "" : x.id })}>
                    <span className="info-nome">{x.nome}</span>
                    <span className="info-barra"><span style={{ width: `${(x.total / maxFi) * 100}%` }} /></span>
                    <span className="info-num">{x.total}{x.criticos > 0 && <em title={`${x.criticos} crítico(s)`}>{x.criticos} crít.</em>}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <section className="info-bloco">
            <h2>Últimos reports</h2>
            {ultimos.length === 0 ? <p className="sub">Nenhum report ainda. Use o botão Report no card.</p> : (
              <ul className="info-reports">
                {ultimos.map(({ r, v }) => (
                  <li key={r.id}>
                    <button onClick={() => v && irPara(`chamados/${v.c.id}`)} disabled={!v}>
                      <span className="ir-cab"><strong>{r.usuario_nome}</strong><span className="mono">{formatarPlaca(r.placa)}</span><span className="sub">{dataHora(r.criado_em)}</span></span>
                      <span className="ir-texto">{r.descricao}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      <section className="dash-cards" aria-label="Veículos em atendimento">
        <div className="secao-topo"><h2>Veículos ({lista.length})</h2><small>Contorno = atendente · selo = alerta de tempo · ✎ Report = escrever o andamento</small></div>
        {lista.length ? (
          <div className="grade-cards">{lista.map((v) => <CardVeiculo key={v.c.id} v={v} aoAbrir={(id) => irPara(`chamados/${id}`)} />)}</div>
        ) : <Vazio>Nenhum veículo com estes filtros.</Vazio>}
      </section>
    </div>
  );
}
