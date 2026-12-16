// Helpers das Edge Functions da Gestão SOS (independentes das funções do painel antigo).
// CORS: só os endereços do sistema (variável SOS_ORIGENS, separada por vírgula, ou o padrão abaixo).
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const ORIGENS = new Set((Deno.env.get("SOS_ORIGENS") ?? "https://painel-print.vercel.app,https://nicolazluz04-lgtm.github.io").split(",").map((s) => s.trim()).filter(Boolean));

export function cors(req: Request): Record<string, string> {
  const o = req.headers.get("origin") ?? "";
  const h: Record<string, string> = { "access-control-allow-headers": "authorization, content-type, apikey, x-client-info", "access-control-allow-methods": "POST, OPTIONS", vary: "Origin" };
  if (ORIGENS.has(o)) h["access-control-allow-origin"] = o;
  return h;
}
export function json(req: Request, corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { ...cors(req), "content-type": "application/json" } });
}
/** Preflight e origem não permitida. Chamadas sem Origin (servidor a servidor) seguem. */
export function barrar(req: Request): Response | null {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  const o = req.headers.get("origin");
  if (o && !ORIGENS.has(o)) return new Response("origem não permitida", { status: 403 });
  return null;
}
export const servico = (): SupabaseClient =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

/** Cliente com o login de quem chamou: o banco aplica o RLS e responde quem é (sos_perfil). */
export function comoUsuario(req: Request): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false }, global: { headers: { Authorization: req.headers.get("authorization") ?? "" } },
  });
}

/** Comparação em tempo constante (tokens). */
export function iguais(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
