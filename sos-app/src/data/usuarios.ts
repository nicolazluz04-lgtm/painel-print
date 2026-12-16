// Acesso (usuário e senha) de cada pessoa. Só o supervisor define.
// Supabase: Edge Function sos-usuarios cria/atualiza a conta no Auth. Demonstração: senha guardada neste navegador.
import { definirSenhaDemo } from "./demo";
import { sb } from "./supabase";

export async function criarAcesso(modo: "demo" | "supabase", usuario: { id: string; login: string }, senha: string) {
  if (senha.length < 8) throw new Error("A senha precisa ter pelo menos 8 caracteres.");
  if (!usuario.login) throw new Error("Preencha o usuário de acesso e salve antes de definir a senha.");
  if (modo === "demo") return definirSenhaDemo(usuario.id, senha);
  const r = await sb().functions.invoke("sos-usuarios", { body: { login: usuario.login, senha } });
  if (r.error) {
    const corpo = await (r.error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(corpo?.erro ?? "Não foi possível criar o acesso. A função sos-usuarios está publicada no Supabase?");
  }
}
