import { useEffect, useState, type ReactNode } from "react";
import { NOME_PERFIL, podeAbrirChamado, podeExcluir, podeVerTela, type Tela } from "../domain/permissoes";
import { useSOS } from "../data/store";
import { irPara } from "../lib/rota";
import { Bolinha } from "./ui";
import { AssistenteIA } from "./OrbeIA";
import { LogoPrint } from "./LogoPrint";
import { JanelaNovoChamado } from "./JanelaNovoChamado";
import { NOME_TEMA, PROXIMO_TEMA, useTema } from "../lib/tema";
import { useAbasConectadas } from "../lib/canal";

const CHAVE_GAVETA = "sos-gaveta";
const ehCelular = () => window.matchMedia("(max-width: 860px)").matches;

const MENU: { tela: Tela; nome: string; icone: string }[] = [
  { tela: "dashboard", nome: "Dashboard", icone: "▦" },
  { tela: "atendimento", nome: "Atendimento", icone: "◫" },
  { tela: "mapa", nome: "Mapa operacional", icone: "⌖" },
  { tela: "chamados", nome: "Chamados SOS", icone: "☰" },
  { tela: "fechamento", nome: "Relatório de fechamento", icone: "✓" },
  { tela: "relatorios", nome: "Custos e relatórios", icone: "▤" },
  { tela: "cadastros", nome: "Cadastros", icone: "⚙" },
  { tela: "notificacoes", nome: "WhatsApp e notificações", icone: "✉" },
  { tela: "exclusoes", nome: "Pedidos de exclusão", icone: "⌫" },
  { tela: "auditoria", nome: "Auditoria", icone: "⎘" },
  { tela: "configuracoes", nome: "Configurações", icone: "⚒" },
];

export function Layout({ tela, children, novaOS = false }: { tela: string; children: ReactNode; novaOS?: boolean }) {
  const { eu, arm, sair, avisos, sinc, agora } = useSOS();
  const abas = useAbasConectadas();
  const { dados } = useSOS();
  const pendentesExclusao = dados.solicitacoes.filter((x) => x.status === "pendente" && (podeExcluir(eu) || x.solicitado_por === eu.id)).length;
  const segSinc = Math.max(0, Math.round((agora.getTime() - sinc.em) / 1000));
  const [aberto, setAberto] = useState(false);
  const [janelaOS, setJanelaOS] = useState(false);
  useEffect(() => { const abrir = () => setJanelaOS(true); window.addEventListener("abrir-os", abrir); return () => window.removeEventListener("abrir-os", abrir); }, []);
  const paramsOS = new URLSearchParams(location.hash.split("?")[1] ?? "");
  const fecharOS = () => { setJanelaOS(false); if (novaOS) irPara("chamados"); };
  const [gavetaFechada, setGavetaFechada] = useState(() => { try { return localStorage.getItem(CHAVE_GAVETA) === "fechada"; } catch { return false; } });
  const { modo, efetivo, alternar } = useTema();
  const alternarGaveta = () => {
    if (ehCelular()) { setAberto(!aberto); return; }
    const nova = !gavetaFechada;
    setGavetaFechada(nova);
    try { localStorage.setItem(CHAVE_GAVETA, nova ? "fechada" : "aberta"); } catch { /* ignora */ }
  };
  const menuVisivel = ehCelular() ? aberto : !gavetaFechada;
  return (
    <div className={`app${aberto ? " menu-aberto" : ""}${gavetaFechada ? " gaveta-fechada" : ""}`}>
      <aside className="lateral" id="menu-lateral" aria-label="Menu principal">
        <div className="marca"><LogoPrint className="marca-print" /><div><strong>Gestão SOS</strong><small>Socorro mecânico e operacional</small></div></div>
        <nav>
          {MENU.filter((m) => podeVerTela(eu, m.tela)).map((m) => (
            <a key={m.tela} href={`#/${m.tela}`} className={tela === m.tela ? "ativo" : ""} onClick={() => setAberto(false)} aria-current={tela === m.tela ? "page" : undefined}>
              <span className="nav-icone" aria-hidden>{m.icone}</span>{m.nome}{m.tela === "exclusoes" && pendentesExclusao > 0 && <b className="nav-selo" aria-label={`${pendentesExclusao} pendente(s)`}>{pendentesExclusao}</b>}
            </a>
          ))}
        </nav>
        <div className="lateral-rodape">
          <div className="quem"><Bolinha cor={eu.cor} tamanho={12} /><div><strong>{eu.nome}</strong><small>{NOME_PERFIL[eu.perfil]}{eu.login ? ` · ${eu.login}` : ""}</small></div></div>
          <button className="btn btn-sec largo" onClick={() => sair()}>Sair</button>
        </div>
      </aside>
      <div className="fundo-menu" onClick={() => setAberto(false)} />
      <div className="principal">
        {arm.modo === "demo" && (
          <div className="faixa-demo" role="note">
            <strong>MODO DEMONSTRAÇÃO</strong><span className="faixa-longa"> — todos os dados, pessoas, placas e posições desta tela são <strong>fictícios</strong> e ficam só neste navegador. Nenhuma mensagem é enviada.</span>
            <span className="faixa-curta"> · dados fictícios, só neste navegador</span>
          </div>
        )}
        <header className="topo">
          <button className={`btn-gaveta${menuVisivel ? " aberta" : ""}`} onClick={alternarGaveta} aria-controls="menu-lateral" aria-expanded={menuVisivel} title={menuVisivel ? "Recolher o menu" : "Abrir o menu"}>
            <span className="gaveta-icone" aria-hidden><i /><i /><i /></span><span className="gaveta-txt">Menu</span>
          </button>
          <AssistenteIA />
          <div className="topo-acoes">
            <span key={sinc.eventos} className={`selo-vivo${sinc.eventos ? " pulsa" : ""}`} role="status" data-abas={abas}
              title={`${arm.modo === "supabase" ? "Conectado ao banco em tempo real" : "Abas deste navegador sincronizadas (demonstração)"} · ${abas} aba(s) aberta(s)${sinc.eventos ? ` · última mudança recebida há ${segSinc < 60 ? `${segSinc}s` : `${Math.round(segSinc / 60)} min`}` : ""}`}>
              <i aria-hidden /> Ao vivo{abas > 1 ? ` · ${abas} abas` : ""}
            </span>
            <button className={`btn-tema tema-${modo}`} onClick={alternar} title={`Tema: ${NOME_TEMA[modo]} — clique para ${NOME_TEMA[PROXIMO_TEMA[modo]].toLowerCase()}`} aria-label={`Tema ${NOME_TEMA[modo]}. Mudar para ${NOME_TEMA[PROXIMO_TEMA[modo]]}`}>
              <span className={`tema-astro ${efetivo}`} aria-hidden />
              <span className="tema-txt">{modo === "auto" ? `Auto · ${efetivo === "dia" ? "Dia" : "Noite"}` : NOME_TEMA[modo]}</span>
            </button>
            {podeVerTela(eu, "tv") && <a className="btn btn-sec btn-tv" href="#/tv" title="Tela cheia para a TV da central: troca de quadro a cada 20 s">📺 Modo TV</a>}
            {podeAbrirChamado(eu, eu.filial_id) && <button className="btn btn-pri" onClick={() => setJanelaOS(true)}>+ Abrir O.S.</button>}
          </div>
        </header>
        <main className="conteudo"><div key={tela} className="troca-tela">{children}</div></main>
      </div>
      {(janelaOS || novaOS) && podeAbrirChamado(eu, eu.filial_id) && <JanelaNovoChamado aoFechar={fecharOS} placaInicial={novaOS ? paramsOS.get("placa") ?? "" : ""} descricaoInicial={novaOS ? paramsOS.get("descricao") ?? "" : ""} />}
      <div className="avisos" aria-live="polite">
        {avisos.slice(-3).map((a) => <div key={a.id} className={`aviso aviso-${a.tipo}`}>{a.texto}</div>)}
      </div>
    </div>
  );
}
