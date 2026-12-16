import { useState } from "react";
import { NOME_PERFIL } from "../domain/permissoes";
import type { Usuario } from "../domain/tipos";
import { lerDemo } from "../data/demo";
import { entrarSupabase, supabaseConfigurado } from "../data/supabase";
import { Bolinha } from "../components/ui";

export function Login({ aoEntrar }: { aoEntrar: (u: Usuario, modo: "demo" | "supabase") => void }) {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [ver, setVer] = useState(false);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const real = supabaseConfigurado();
  const demoPermitido = window.SOS_CONFIG?.PERMITIR_DEMO !== false || !real;
  const [mostrarDemo, setMostrarDemo] = useState(!real);
  const demo = mostrarDemo ? lerDemo().usuarios.filter((u) => u.ativo) : [];

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setErro(""); setEnviando(true);
    try { aoEntrar(await entrarSupabase(email, senha), "supabase"); }
    catch (x) { setErro((x as Error).message); }
    finally { setEnviando(false); }
  }

  return (
    <div className="login">
      <div className="login-cartao">
        <div className="marca grande"><span className="marca-logo">SOS</span><div><strong>Gestão SOS</strong><small>Socorro mecânico e operacional da frota</small></div></div>
        {real ? (
          <form onSubmit={entrar} className="login-form">
            <label className="campo"><span className="campo-rotulo">E-mail</span>
              <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label className="campo"><span className="campo-rotulo">Senha</span>
              <input type={ver ? "text" : "password"} autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} /></label>
            <label className="check"><input type="checkbox" checked={ver} onChange={(e) => setVer(e.target.checked)} /> Mostrar senha</label>
            {erro && <p className="erro-texto" role="alert">{erro}</p>}
            <button className="btn btn-pri largo" disabled={enviando}>{enviando ? "Entrando…" : "Entrar"}</button>
          </form>
        ) : (
          <p className="aviso-config">O banco de dados ainda não foi configurado neste endereço (arquivo <code>config.js</code>). Por enquanto, só o modo demonstração está disponível.</p>
        )}
        {demoPermitido && (
          <section className="login-demo">
            {!mostrarDemo ? (
              <button className="btn btn-link" onClick={() => setMostrarDemo(true)}>Entrar no modo demonstração (dados fictícios)</button>
            ) : (
              <>
                <h3>Modo demonstração <small>dados fictícios, só neste navegador</small></h3>
                <p className="login-demo-dica">Escolha um perfil para conhecer o sistema:</p>
                <div className="login-demo-lista">
                  {demo.map((u) => (
                    <button key={u.id} className="btn-demo" onClick={() => aoEntrar(u, "demo")}>
                      <Bolinha cor={u.cor} tamanho={12} /><span><strong>{u.nome}</strong><small>{NOME_PERFIL[u.perfil]}</small></span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
