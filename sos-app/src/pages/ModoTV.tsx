// MODO TV: tela cheia para a parede da central. Sem menu, letras grandes, troca de quadro a cada 20 s.
// Quadros: Agora (números + atrasados), Fila por etapa (com o cronômetro de prazo), Equipe e compras, Indicadores do dia e Mapa.
// Atualiza sozinho (mesma conexão ao vivo do painel). Esc ou "Sair" volta ao painel.
import { useEffect, useMemo, useState } from "react";
import { useSOS, useChamadosVisiveis } from "../data/store";
import { chamadoAberto, FASES_CARD, formatarPlaca } from "../domain/regras";
import { cronometroAtual, prazosDe } from "../domain/campo";
import { formatarDuracao } from "../domain/alertas";
import { farol, fmtH, metasDe, temposOperacao } from "../lib/kpis";
import { ordenarPorGravidade, useVisao, type ChamadoVisao } from "../lib/visao";
import { FiguraVeiculo } from "../components/VehicleIcon";
import { FaixaEquipe, PainelCompras } from "../components/Equipe";
import { MapaOperacional } from "../components/MapaOperacional";
import { irPara } from "../lib/rota";
import { LogoPrint } from "../components/LogoPrint";

const QUADROS = ["Agora", "Fila por etapa", "Equipe", "Indicadores", "Mapa"] as const;
const SEGUNDOS = 20;

export function ModoTV() {
  const { dados, agora, arm, sinc } = useSOS();
  const visao = useVisao();
  const chamados = useChamadosVisiveis();
  const [q, setQ] = useState(0);
  const [pausado, setPausado] = useState(false);
  const [seg, setSeg] = useState(SEGUNDOS);
  const prazos = prazosDe(dados.config);
  const metas = metasDe(dados.config);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") sair();
      else if (e.key === "ArrowRight") { setQ((x) => (x + 1) % QUADROS.length); setSeg(SEGUNDOS); }
      else if (e.key === "ArrowLeft") { setQ((x) => (x + QUADROS.length - 1) % QUADROS.length); setSeg(SEGUNDOS); }
      else if (e.key === " ") { e.preventDefault(); setPausado((p) => !p); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => {
    if (pausado) return;
    const t = setInterval(() => setSeg((s) => { if (s <= 1) { setQ((x) => (x + 1) % QUADROS.length); return SEGUNDOS; } return s - 1; }), 1000);
    return () => clearInterval(t);
  }, [pausado]);

  const ativos = useMemo(() => visao.filter((v) => chamadoAberto(v.c) && v.situacao !== "liberado").sort(ordenarPorGravidade), [visao]);
  const liberadosHoje = visao.filter((v) => v.c.liberado_em && new Date(v.c.liberado_em).toDateString() === agora.toDateString()).length;
  const criticos = ativos.filter((v) => v.mon.nivel === "critico").length;
  const atrasados = ativos.filter((v) => { const c = cronometroAtual(v.marcos, prazos); return c && !c.pausado && c.cor === "vermelho"; });
  const tempos = useMemo(() => temposOperacao(dados.atualizacoes, chamados, { agora, dias: 1, metas, limiteCriticoMin: dados.config.limite_critico }), [dados.atualizacoes, chamados, agora, metas, dados.config.limite_critico]);
  const atendentes = dados.usuarios.filter((u) => u.atendente && u.ativo);

  return (
    <div className="tv" data-quadro={QUADROS[q]}>
      <header className="tv-topo">
        <div className="tv-marca"><LogoPrint className="marca-print" /><strong>Central SOS</strong></div>
        <nav className="tv-abas" aria-label="Quadros do Modo TV">
          {QUADROS.map((nome, i) => <button key={nome} className={i === q ? "ativo" : ""} onClick={() => { setQ(i); setSeg(SEGUNDOS); }}>{nome}</button>)}
        </nav>
        <div className="tv-direita">
          <span key={sinc.eventos} className={`selo-vivo${sinc.eventos ? " pulsa" : ""}`}><i aria-hidden /> Ao vivo{arm.modo === "demo" ? " · demonstração" : ""}</span>
          <span className="tv-relogio">{agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
          <button className="tv-btn" onClick={() => setPausado((p) => !p)} aria-label={pausado ? "Continuar a troca de quadros" : "Pausar a troca de quadros"}>{pausado ? "▶" : `⏸ ${seg}s`}</button>
          <button className="tv-btn" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()).catch?.(() => {})}>⛶ Tela cheia</button>
          <button className="tv-btn" onClick={sair}>Sair</button>
        </div>
      </header>
      <div className="tv-progresso" style={{ width: `${((SEGUNDOS - seg) / SEGUNDOS) * 100}%` }} aria-hidden />

      <main key={q} className="tv-quadro">
        {q === 0 && (
          <div className="tv-agora">
            <div className="tv-numeros">
              <Numero rot="Veículos parados" v={ativos.length} />
              <Numero rot="Críticos" v={criticos} cor={criticos ? "vermelho" : "verde"} />
              <Numero rot="Prazo estourado" v={atrasados.length} cor={atrasados.length ? "vermelho" : "verde"} />
              <Numero rot="Sem responsável" v={ativos.filter((v) => !v.c.atendente_id).length} cor={ativos.some((v) => !v.c.atendente_id) ? "amarelo" : "verde"} />
              <Numero rot="Carregados parados" v={ativos.filter((v) => v.c.carga === "carregado").length} cor="amarelo" />
              <Numero rot="Aguardando peça" v={ativos.filter((v) => v.pedido).length} />
              <Numero rot="Liberados hoje" v={liberadosHoje} cor="verde" />
            </div>
            <h2>Precisam de atenção</h2>
            <div className="tv-linhas">
              {ativos.slice(0, 7).map((v) => <LinhaTV key={v.c.id} v={v} />)}
              {!ativos.length && <p className="tv-vazio">✓ Nenhum veículo parado agora.</p>}
            </div>
          </div>
        )}
        {q === 1 && (
          <div className="tv-kanban">
            {FASES_CARD.slice(0, 4).map((f, i) => {
              const daFase = ativos.filter((v) => v.marcos.fase === i);
              return (
                <section key={f.id}>
                  <h2>{f.nome} <b>{daFase.length}</b></h2>
                  {daFase.slice(0, 6).map((v) => <CartaoTV key={v.c.id} v={v} />)}
                  {daFase.length > 6 && <p className="tv-mais">+ {daFase.length - 6}</p>}
                </section>
              );
            })}
          </div>
        )}
        {q === 2 && (
          <div className="tv-equipe">
            <FaixaEquipe atendentes={atendentes} visao={visao} aoAbrir={() => {}} />
            <PainelCompras visao={visao} agora={agora} aoAbrir={() => {}} />
            {!visao.some((v) => v.pedido) && <p className="tv-vazio">Nenhum veículo aguardando peça ou terceiro.</p>}
          </div>
        )}
        {q === 3 && (
          <div className="tv-indicadores">
            <Indicador rot="Tempo de resposta" v={tempos.respostaMin != null ? `${Math.round(tempos.respostaMin)} min` : "—"} meta={`meta ${metas.resposta_min} min`} cor={farol(tempos.respostaMin, metas.resposta_min, true)} />
            <Indicador rot="Até o mecânico chegar" v={tempos.chegadaH != null ? fmtH(tempos.chegadaH) : "—"} meta={`meta ${fmtH(metas.chegada_h)}`} cor={farol(tempos.chegadaH, metas.chegada_h, true)} />
            <Indicador rot="Até liberar" v={tempos.liberarH != null ? fmtH(tempos.liberarH) : "—"} meta={`meta ${fmtH(metas.liberar_h)}`} cor={farol(tempos.liberarH, metas.liberar_h, true)} />
            <Indicador rot="Liberados no prazo" v={tempos.slaPct != null ? `${Math.round(tempos.slaPct)}%` : "—"} meta={`meta ${metas.sla_pct}%`} cor={farol(tempos.slaPct, metas.sla_pct, false, true)} />
            <p className="tv-nota">Últimas 24 horas · chamados abertos no período</p>
          </div>
        )}
        {q === 4 && (
          <div className="tv-mapa">
            {ativos.some((v) => v.posicao?.fonte === "demo") && <p className="nota-demo">Posições fictícias de demonstração.</p>}
            <MapaOperacional itens={ativos} selecionado={null} aoSelecionar={() => {}} altura="100%" />
          </div>
        )}
      </main>
    </div>
  );
}

function sair() { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); irPara("atendimento"); }

function Numero({ rot, v, cor = "" }: { rot: string; v: number; cor?: string }) {
  return <div className={`tv-num ${cor}`}><strong>{v}</strong><span>{rot}</span></div>;
}
function Indicador({ rot, v, meta, cor }: { rot: string; v: string; meta: string; cor: string }) {
  return <div className={`tv-ind farol-${cor}`}><span>{rot}</span><strong>{v}</strong><small>{meta}</small></div>;
}
function Cronometro({ v }: { v: ChamadoVisao }) {
  const { dados } = useSOS();
  const c = cronometroAtual(v.marcos, prazosDe(dados.config));
  if (!c) return null;
  return <span className={`tv-crono sla-${c.pausado ? "pausa" : c.cor}`}>{c.pausado ? "⏸ " : ""}{formatarDuracao(Math.round(c.min))}<small> / {formatarDuracao(c.prazo)}</small></span>;
}
function LinhaTV({ v }: { v: ChamadoVisao }) {
  return (
    <div className={`tv-linha nivel-${v.mon.nivel}`} style={{ "--cor-atendente": v.cor } as React.CSSProperties}>
      <FiguraVeiculo desenho={v.tipoVeiculo?.desenho} largura={86} />
      <span className="tv-placa">{formatarPlaca(v.c.placa)}</span>
      <span className="tv-info"><strong>{v.ocorrencia?.nome ?? "—"}</strong><small>{v.filial?.nome} · {v.c.local_descricao || ""}</small></span>
      <span className="tv-fase">{FASES_CARD[v.marcos.fase]?.nome}</span>
      <span className="tv-quem"><i style={{ background: v.cor }} />{v.atendente?.nome ?? "Sem responsável"}</span>
      <Cronometro v={v} />
      {v.c.carga === "carregado" && <span className="tag-carga carregado">⚠ Carregado</span>}
    </div>
  );
}
function CartaoTV({ v }: { v: ChamadoVisao }) {
  return (
    <div className={`tv-cartao nivel-${v.mon.nivel}`} style={{ "--cor-atendente": v.cor } as React.CSSProperties}>
      <span className="tv-placa">{formatarPlaca(v.c.placa)}</span>
      <Cronometro v={v} />
      <small>{v.atendente?.nome ?? "Sem responsável"} · {v.filial?.nome}</small>
      {v.pedido && <small className="tv-peca">⏸ {v.pedido.texto}</small>}
    </div>
  );
}
