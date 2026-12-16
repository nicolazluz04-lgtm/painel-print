import { useEffect, useState } from "react";
import { podeVerTela, type Tela } from "./domain/permissoes";
import type { Dados, Usuario } from "./domain/tipos";
import type { Armazenamento } from "./data/armazenamento";
import { criarDemo, lerDemo } from "./data/demo";
import { ProvedorSOS, useSOS } from "./data/store";
import { criarSupabase, sessaoExistente } from "./data/supabase";
import { Layout } from "./components/Layout";
import { useRota } from "./lib/rota";
import { Login } from "./pages/Login";
import { Dashboard } from "./pages/Dashboard";
import { Mapa } from "./pages/Mapa";
import { Chamados } from "./pages/Chamados";
import { NovoChamadoPagina } from "./pages/NovoChamado";
import { ChamadoDetalhe } from "./pages/ChamadoDetalhe";
import { Frota } from "./pages/Frota";
import { Financeiro } from "./pages/Financeiro";
import { Cadastros } from "./pages/Cadastros";
import { Relatorios } from "./pages/Relatorios";
import { Notificacoes } from "./pages/Notificacoes";
import { AuditoriaPagina } from "./pages/Auditoria";
import { Configuracoes } from "./pages/Configuracoes";

const CHAVE_DEMO = "gestao-sos-demo-usuario";

export function App() {
  const [arm, setArm] = useState<Armazenamento | null>(null);
  const [dados, setDados] = useState<Dados | null>(null);
  const [iniciando, setIniciando] = useState(true);
  const [erro, setErro] = useState("");

  async function iniciar(u: Usuario, modo: "demo" | "supabase") {
    try {
      const a = modo === "demo" ? criarDemo(u) : criarSupabase(u);
      if (modo === "demo") sessionStorage.setItem(CHAVE_DEMO, u.id);
      setDados(await a.carregar());
      setArm(a);
    } catch (e) { setErro((e as Error).message); }
  }

  useEffect(() => {
    (async () => {
      const idDemo = sessionStorage.getItem(CHAVE_DEMO);
      const u = idDemo ? lerDemo().usuarios.find((x) => x.id === idDemo) : null;
      if (u) await iniciar(u, "demo");
      else { const real = await sessaoExistente(); if (real) await iniciar(real, "supabase"); }
      setIniciando(false);
    })();
  }, []);

  if (iniciando) return <div className="carregando">Carregando…</div>;
  if (!arm || !dados) return <>{erro && <p className="erro-global">{erro}</p>}<Login aoEntrar={iniciar} /></>;
  return (
    <ProvedorSOS arm={arm} dadosIniciais={dados} aoSair={() => { sessionStorage.removeItem(CHAVE_DEMO); setArm(null); setDados(null); location.hash = ""; }}>
      <Telas />
    </ProvedorSOS>
  );
}

function Telas() {
  const { eu } = useSOS();
  const [tela = eu.perfil === "financeiro" ? "financeiro" : "dashboard", p1, p2] = useRota();
  const permitido = podeVerTela(eu, tela as Tela);
  let pagina: React.JSX.Element;
  if (!permitido) pagina = <div className="vazio">Seu perfil não tem acesso a esta tela.</div>;
  else switch (tela) {
    case "dashboard": pagina = <Dashboard />; break;
    case "mapa": pagina = <Mapa />; break;
    case "chamados": pagina = p1 === "novo" ? <NovoChamadoPagina /> : p1 ? <ChamadoDetalhe id={p1} /> : <Chamados />; break;
    case "frota": pagina = <Frota />; break;
    case "financeiro": pagina = <Financeiro />; break;
    case "cadastros": pagina = <Cadastros tipo={p1} id={p2} />; break;
    case "relatorios": pagina = <Relatorios />; break;
    case "notificacoes": pagina = <Notificacoes />; break;
    case "auditoria": pagina = <AuditoriaPagina />; break;
    case "configuracoes": pagina = <Configuracoes />; break;
    default: pagina = <div className="vazio">Tela não encontrada.</div>;
  }
  return <Layout tela={tela}>{pagina}</Layout>;
}
