// Criação do acesso (login e senha) no Supabase Auth, pela Edge Function sos-usuarios (só supervisor).
import { sb } from "./supabase";

export async function criarAcesso(email: string, senha: string) {
  if (senha.length < 8) throw new Error("A senha precisa ter pelo menos 8 caracteres.");
  const r = await sb().functions.invoke("sos-usuarios", { body: { email, senha } });
  if (r.error) {
    const corpo = await (r.error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(corpo?.erro ?? "Não foi possível criar o acesso. A função sos-usuarios está publicada no Supabase?");
  }
}
