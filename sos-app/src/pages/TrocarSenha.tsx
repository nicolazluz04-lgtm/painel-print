// Primeiro acesso (ou senha redefinida pelo supervisor): a pessoa cria a própria senha antes de usar o sistema.
import { useState } from "react";
import { LogoPrint } from "../components/LogoPrint";
import { trocarMinhaSenha, validarNovaSenha } from "../data/supabase";
import type { Usuario } from "../domain/tipos";

export function TrocarSenha({ usuario, aoConcluir, aoSair }: { usuario: Usuario; aoConcluir: () => void; aoSair: () => void }) {
  const [nova, setNova] = useState("");
  const [confirma, setConfirma] = useState("");
  const [ver, setVer] = useState(false);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const msg = validarNovaSenha(nova, confirma);
    if (msg) return setErro(msg);
    setSalvando(true);
    try { await trocarMinhaSenha(nova); aoConcluir(); }
    catch (x) { setErro((x as Error).message); setSalvando(false); }
  }
  return (
    <div className="login">
      <div className="login-cartao">
        <div className="login-marca"><LogoPrint className="login-logo" /><strong>Crie a sua senha</strong>
          <small>Olá, {usuario.nome}. Por segurança, troque a senha inicial antes de continuar.</small></div>
        <form onSubmit={salvar} className="login-form">
          <label className="campo"><span className="campo-rotulo">Nova senha</span>
            <input type={ver ? "text" : "password"} autoComplete="new-password" required value={nova} onChange={(e) => { setErro(""); setNova(e.target.value); }} /></label>
          <label className="campo"><span className="campo-rotulo">Repita a nova senha</span>
            <input type={ver ? "text" : "password"} autoComplete="new-password" required value={confirma} onChange={(e) => { setErro(""); setConfirma(e.target.value); }} /></label>
          <label className="check"><input type="checkbox" checked={ver} onChange={(e) => setVer(e.target.checked)} /> Mostrar senha</label>
          <p className="login-dica">Pelo menos 8 caracteres, com letras e números, diferente da senha inicial. Só você fica sabendo.</p>
          {erro && <p className="erro-texto" role="alert">{erro}</p>}
          <button className="btn btn-pri largo login-entrar" disabled={salvando}>{salvando ? "Salvando…" : "Salvar e entrar"}</button>
          <button type="button" className="btn btn-link" onClick={aoSair}>Sair</button>
        </form>
      </div>
    </div>
  );
}
