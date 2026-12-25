import { useState } from "react";
import { NOME_PERFIL } from "../domain/permissoes";
import type { Usuario } from "../domain/tipos";
import { entrarDemo, lerDemo, SENHA_DEMO_PADRAO } from "../data/demo";
import { entrarSupabase, supabaseConfigurado } from "../data/supabase";
import { Bolinha } from "../components/ui";
import { LogoPrint } from "../components/LogoPrint";

export function Login({ aoEntrar }: { aoEntrar: (u: Usuario, modo: "demo" | "supabase") => void }) {
  const real = supabaseConfigurado();
  const demoPermitido = window.SOS_CONFIG?.PERMITIR_DEMO !== false || !real;
  const [modoDemo, setModoDemo] = useState(!real);
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [ver, setVer] = useState(false);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [rapido, setRapido] = useState(false);
  const demo = modoDemo ? lerDemo().usuarios.filter((u) => u.ativo) : [];

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setErro(""); setEnviando(true);
    try {
      if (modoDemo) aoEntrar(await entrarDemo(usuario, senha), "demo");
      else aoEntrar(await entrarSupabase(usuario, senha), "supabase");
    } catch (x) { setErro((x as Error).message); }
    finally { setEnviando(false); }
  }

  return (
    <div className="login">
      <div className="login-cartao">
        <div className="login-marca">
          <LogoPrint className="login-logo" />
          <strong>Gestão SOS</strong>
          <small>Socorro mecânico e operacional da frota</small>
        </div>
        {modoDemo && <p className="login-selo-demo">MODO DEMONSTRAÇÃO · dados fictícios, só neste navegador</p>}
        <form onSubmit={entrar} className="login-form">
          <label className="campo"><span className="campo-rotulo">Usuário ou e-mail</span>
            <input name="usuario" autoComplete="username" autoCapitalize="none" spellCheck={false} required placeholder="nome@transprint.com.br" value={usuario} onChange={(e) => setUsuario(e.target.value)} /></label>
          <label className="campo"><span className="campo-rotulo">Senha</span>
            <input name="senha" type={ver ? "text" : "password"} autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} /></label>
          <label className="check"><input type="checkbox" checked={ver} onChange={(e) => setVer(e.target.checked)} /> Mostrar senha</label>
          {erro && <p className="erro-texto" role="alert">{erro}</p>}
          <button className="btn btn-pri largo login-entrar" disabled={enviando}>{enviando ? "Entrando…" : "Entrar"}</button>
          <p className="login-dica">Entre com o seu e-mail @transprint.com.br (ou o usuário) e a senha. No primeiro acesso o sistema pede para você criar a sua senha. Esqueceu? Peça ao supervisor uma nova.</p>
        </form>
        {!real && !modoDemo && <p className="aviso-config">O banco de dados ainda não foi configurado neste endereço.</p>}
        {real && demoPermitido && (
          <button className="btn btn-link" onClick={() => { setModoDemo(!modoDemo); setErro(""); }}>{modoDemo ? "Voltar ao acesso real" : "Conhecer no modo demonstração (dados fictícios)"}</button>
        )}
        {modoDemo && (
          <section className="login-demo">
            <p className="login-demo-dica">Usuários de exemplo: {demo.map((u, i) => <span key={u.id}>{i > 0 && ", "}<code>{u.login}</code></span>)} · senha inicial <code>{SENHA_DEMO_PADRAO}</code></p>
            {!rapido ? <button className="btn btn-link" onClick={() => setRapido(true)}>Entrar rápido escolhendo um perfil</button> : (
              <div className="login-demo-lista">
                {demo.map((u) => (
                  <button key={u.id} className="btn-demo" onClick={() => aoEntrar(u, "demo")}>
                    <Bolinha cor={u.cor} tamanho={12} /><span><strong>{u.nome}</strong><small>{NOME_PERFIL[u.perfil]}</small></span>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
