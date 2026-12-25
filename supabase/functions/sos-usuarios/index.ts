// Define o acesso (usuário e senha no Supabase Auth) de uma pessoa já cadastrada em sos_usuarios,
// ou troca a senha. Só o supervisor ou o administrador: quem decide é o banco (sos_perfil() com o login de quem chamou).
// POST { login, senha }   (compatível: { email, senha } para contas antigas por e-mail)
// A conta do Auth usa o e-mail do cadastro (ex.: nome@transprint.com.br) ou, sem e-mail, o técnico "<login>@usuarios.gestao-sos.local".
// Toda senha definida aqui é provisória: a pessoa é obrigada a criar a própria no próximo acesso (user_metadata.trocar_senha).
import { barrar, comoUsuario, json, servico } from "../_sos/http.ts";

const DOMINIO_LOGIN = "usuarios.gestao-sos.local";
const LOGIN_VALIDO = /^[a-z0-9][a-z0-9._-]{2,29}$/;

Deno.serve(async (req) => {
  const p = barrar(req); if (p) return p;
  if (req.method !== "POST") return json(req, { erro: "Método não permitido." }, 405);
  const perfil = await comoUsuario(req).rpc("sos_perfil");
  if (perfil.data !== "supervisor" && perfil.data !== "adm") return json(req, { erro: "Somente o supervisor ou o administrador definem acessos." }, 403);

  const b = await req.json().catch(() => ({}));
  const login = String(b.login ?? "").trim().toLowerCase();
  const emailAntigo = String(b.email ?? "").trim().toLowerCase();
  const senha = String(b.senha ?? "");
  if (senha.length < 8) return json(req, { erro: "A senha precisa ter pelo menos 8 caracteres." }, 400);

  const sb = servico();
  let email: string;
  if (login) {
    if (!LOGIN_VALIDO.test(login)) return json(req, { erro: "Usuário inválido." }, 400);
    const cad = await sb.from("sos_usuarios").select("id, email").eq("login", login).maybeSingle();
    if (!cad.data) return json(req, { erro: "Cadastre a pessoa na Gestão SOS antes de definir a senha." }, 400);
    email = (cad.data.email ? String(cad.data.email) : `${login}@${DOMINIO_LOGIN}`).toLowerCase();
  } else {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailAntigo)) return json(req, { erro: "Informe o usuário." }, 400);
    const cad = await sb.from("sos_usuarios").select("id").eq("email", emailAntigo).maybeSingle();
    if (!cad.data) return json(req, { erro: "Cadastre a pessoa na Gestão SOS antes de definir a senha." }, 400);
    email = emailAntigo;
  }

  // Procura a conta no Auth (paginado).
  let id: string | null = null;
  for (let page = 1; page < 50 && !id; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 });
    if (error) return json(req, { erro: error.message }, 500);
    id = data.users.find((u) => (u.email ?? "").toLowerCase() === email)?.id ?? null;
    if (data.users.length < 200) break;
  }
  const meta = { user_metadata: { trocar_senha: true } };
  const r = id ? await sb.auth.admin.updateUserById(id, { password: senha, email_confirm: true, ...meta })
               : await sb.auth.admin.createUser({ email, password: senha, email_confirm: true, ...meta });
  if (r.error) return json(req, { erro: r.error.message }, 400);
  return json(req, { ok: true, criado: !id });
});
