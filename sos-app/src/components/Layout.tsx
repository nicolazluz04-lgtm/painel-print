import { useState, type ReactNode } from "react";
import { NOME_PERFIL, podeAbrirChamado, podeDecidirPagamento, podeVerTela, type Tela } from "../domain/permissoes";
import { useSOS } from "../data/store";
import { irPara } from "../lib/rota";
import { Bolinha } from "./ui";
import { AssistenteIA } from "./OrbeIA";

const MENU: { tela: Tela; nome: string; icone: string }[] = [
  { tela: "dashboard", nome: "Dashboard", icone: "▦" },
  { tela: "mapa", nome: "Mapa operacional", icone: "⌖" },
  { tela: "chamados", nome: "Chamados SOS", icone: "☰" },
  { tela: "financeiro", nome: "Financeiro", icone: "$" },
  { tela: "frota", nome: "Frota", icone: "⛟" },
  { tela: "relatorios", nome: "Custos e relatórios", icone: "▤" },
  { tela: "cadastros", nome: "Cadastros", icone: "⚙" },
  { tela: "notificacoes", nome: "WhatsApp e notificações", icone: "✉" },
  { tela: "auditoria", nome: "Auditoria", icone: "⎘" },
  { tela: "configuracoes", nome: "Configurações", icone: "⚒" },
];

export function Layout({ tela, children }: { tela: string; children: ReactNode }) {
  const { eu, arm, sair, avisos, dados } = useSOS();
  const pendentesFin = podeDecidirPagamento(eu) ? dados.pagamentos.filter((p) => p.status === "pendente" || p.status === "aprovado").length : 0;
  const [aberto, setAberto] = useState(false);
  const ir = (t: string) => { irPara(t); setAberto(false); };
  return (
    <div className={`app${aberto ? " menu-aberto" : ""}`}>
      <aside className="lateral" aria-label="Menu principal">
        <div className="marca"><span className="marca-logo">SOS</span><div><strong>Gestão SOS</strong><small>Socorro mecânico e operacional</small></div></div>
        <nav>
          {MENU.filter((m) => podeVerTela(eu, m.tela)).map((m) => (
            <a key={m.tela} href={`#/${m.tela}`} className={tela === m.tela ? "ativo" : ""} onClick={() => setAberto(false)} aria-current={tela === m.tela ? "page" : undefined}>
              <span className="nav-icone" aria-hidden>{m.icone}</span>{m.nome}{m.tela === "financeiro" && pendentesFin > 0 && <span className="nav-badge" title="Solicitações aguardando o financeiro">{pendentesFin}</span>}
            </a>
          ))}
        </nav>
        <div className="lateral-rodape">
          <div className="quem"><Bolinha cor={eu.cor} tamanho={12} /><div><strong>{eu.nome}</strong><small>{NOME_PERFIL[eu.perfil]}</small></div></div>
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
          <button className="btn-icone hamburguer" onClick={() => setAberto(!aberto)} aria-label="Abrir menu">☰</button>
          <AssistenteIA />
          <div className="topo-acoes">
            {podeAbrirChamado(eu, eu.filial_id) && <button className="btn btn-pri" onClick={() => ir("chamados/novo")}>+ Novo chamado</button>}
          </div>
        </header>
        <main className="conteudo">{children}</main>
      </div>
      <div className="avisos" aria-live="polite">
        {avisos.slice(-3).map((a) => <div key={a.id} className={`aviso aviso-${a.tipo}`}>{a.texto}</div>)}
      </div>
    </div>
  );
}
