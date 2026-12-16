// Cria o acesso (login e senha no Supabase Auth) de um usuário já cadastrado em sos_usuarios,
// ou troca a senha. Só o supervisor: quem decide é o banco (sos_perfil() com o login de quem chamou).
// POST { email, senha }
import { barrar, comoUsuario, json, servico } from "../_sos/http.ts";

Deno.serve(async (req) => {
  const p = barrar(req); if (p) return p;
  if (req.method !== "POST") return json(req, { erro: "Método não permitido." }, 405);
  const perfil = await comoUsuario(req).rpc("sos_perfil");
  if (perfil.data !== "supervisor") return json(req, { erro: "Somente o supervisor cria acessos." }, 403);

  const b = await req.json().catch(() => ({}));
  const email = String(b.email ?? "").trim().toLowerCase();
  const senha = String(b.senha ?? "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(req, { erro: "E-mail inválido." }, 400);
  if (senha.length < 8) return json(req, { erro: "A senha precisa ter pelo menos 8 caracteres." }, 400);

  const sb = servico();
  const cad = await sb.from("sos_usuarios").select("id").eq("email", email).maybeSingle();
  if (!cad.data) return json(req, { erro: "Cadastre o usuário na Gestão SOS antes de criar o acesso." }, 400);

  // Procura a conta no Auth (paginado).
  let id: string | null = null;
  for (let page = 1; page < 50 && !id; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 });
    if (error) return json(req, { erro: error.message }, 500);
    id = data.users.find((u) => (u.email ?? "").toLowerCase() === email)?.id ?? null;
    if (data.users.length < 200) break;
  }
  const r = id ? await sb.auth.admin.updateUserById(id, { password: senha, email_confirm: true })
               : await sb.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (r.error) return json(req, { erro: r.error.message }, 400);
  return json(req, { ok: true, criado: !id });
});
