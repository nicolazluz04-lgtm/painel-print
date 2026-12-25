import { useEffect, useState } from "react";
import { podeVerTela, type Tela } from "./domain/permissoes";
import type { Dados, Usuario } from "./domain/tipos";
import type { Armazenamento } from "./data/armazenamento";
import { criarDemo, lerDemo } from "./data/demo";
import { ProvedorSOS, useSOS } from "./data/store";
import { criarSupabase, precisaTrocarSenha, sairSupabase, sessaoExistente } from "./data/supabase";
import { TrocarSenha } from "./pages/TrocarSenha";
import { Layout } from "./components/Layout";
import { useRota } from "./lib/rota";
import { Login } from "./pages/Login";
import { Dashboard } from "./pages/Dashboard";
import { Atendimento } from "./pages/Atendimento";
import { Mapa } from "./pages/Mapa";
import { Chamados } from "./pages/Chamados";
import { ChamadoDetalhe } from "./pages/ChamadoDetalhe";
import { Cadastros } from "./pages/Cadastros";
import { Relatorios } from "./pages/Relatorios";
import { Notificacoes } from "./pages/Notificacoes";
import { AuditoriaPagina } from "./pages/Auditoria";
import { Configuracoes } from "./pages/Configuracoes";
import { ModoTV } from "./pages/ModoTV";
import { Exclusoes } from "./pages/Exclusoes";
import { Fechamento } from "./pages/Fechamento";

const CHAVE_DEMO = "gestao-sos-demo-usuario";

export function App() {
  const [arm, setArm] = useState<Armazenamento | null>(null);
  const [dados, setDados] = useState<Dados | null>(null);
  const [iniciando, setIniciando] = useState(true);
  const [erro, setErro] = useState("");
  const [trocar, setTrocar] = useState<Usuario | null>(null);

  async function iniciar(u: Usuario, modo: "demo" | "supabase") {
    try {
      if (modo === "supabase" && await precisaTrocarSenha()) { setTrocar(u); return; }
      setTrocar(null);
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
  if (trocar) return <TrocarSenha usuario={trocar} aoConcluir={() => iniciar(trocar, "supabase")} aoSair={async () => { await sairSupabase(); setTrocar(null); }} />;
  if (!arm || !dados) return <>{erro && <p className="erro-global">{erro}</p>}<Login aoEntrar={iniciar} /></>;
  return (
    <ProvedorSOS arm={arm} dadosIniciais={dados} aoSair={() => { sessionStorage.removeItem(CHAVE_DEMO); setArm(null); setDados(null); location.hash = ""; }}>
      <Telas />
    </ProvedorSOS>
  );
}

function Telas() {
  const { eu } = useSOS();
  const [tela = "dashboard", p1, p2] = useRota();
  const permitido = podeVerTela(eu, tela as Tela);
  let pagina: React.JSX.Element;
  if (permitido && tela === "tv") return <ModoTV />;
  if (!permitido) pagina = <div className="vazio">Seu perfil não tem acesso a esta tela.</div>;
  else switch (tela) {
    case "dashboard": pagina = <Dashboard />; break;
    case "atendimento": pagina = <Atendimento />; break;
    case "exclusoes": pagina = <Exclusoes />; break;
    case "fechamento": pagina = <Fechamento />; break;
    case "mapa": pagina = <Mapa />; break;
    case "chamados": pagina = p1 && p1 !== "novo" ? <ChamadoDetalhe id={p1} /> : <Chamados />; break;
    case "cadastros": pagina = <Cadastros tipo={p1} id={p2} />; break;
    case "relatorios": pagina = <Relatorios />; break;
    case "notificacoes": pagina = <Notificacoes />; break;
    case "auditoria": pagina = <AuditoriaPagina />; break;
    case "configuracoes": pagina = <Configuracoes />; break;
    default: pagina = <div className="vazio">Tela não encontrada.</div>;
  }
  return <Layout tela={tela} novaOS={permitido && tela === "chamados" && p1 === "novo"}>{pagina}</Layout>;
}
