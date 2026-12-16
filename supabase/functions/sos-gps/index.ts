// Recebe posições de rastreadores GPS (ou da plataforma do rastreador) e grava em sos_posicoes,
// ligando ao chamado em aberto da mesma placa. Autenticação: cabeçalho x-gps-token = segredo SOS_GPS_TOKEN.
// POST { placa, lat, lng, data? }  ou  { posicoes: [{ placa, lat, lng, data? }, ...] }  (até 500 por chamada)
import { iguais, servico } from "../_sos/http.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("método", { status: 405 });
  if (!iguais(req.headers.get("x-gps-token") ?? "", Deno.env.get("SOS_GPS_TOKEN") ?? "")) return new Response("forbidden", { status: 403 });
  const b = await req.json().catch(() => null);
  const lista: { placa?: string; lat?: number; lng?: number; data?: string }[] = Array.isArray(b?.posicoes) ? b.posicoes : b ? [b] : [];
  if (!lista.length || lista.length > 500) return Response.json({ erro: "Envie de 1 a 500 posições." }, { status: 400 });
  const sb = servico();
  const placas = [...new Set(lista.map((p) => String(p.placa ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "")))];
  const { data: abertos } = await sb.from("sos_chamados").select("id, placa").in("placa", placas).not("etapa", "in", "(encerrado,cancelado)");
  const chamadoDa = new Map((abertos ?? []).map((c) => [c.placa, c.id]));
  const linhas = [], ignorados: string[] = [];
  for (const p of lista) {
    const placa = String(p.placa ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const lat = Number(p.lat), lng = Number(p.lng);
    if (!/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(placa) || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) { ignorados.push(String(p.placa)); continue; }
    const quando = p.data && !Number.isNaN(Date.parse(p.data)) ? new Date(p.data).toISOString() : new Date().toISOString();
    linhas.push({ placa, lat, lng, fonte: "gps", registrado_em: quando, chamado_id: chamadoDa.get(placa) ?? null, usuario_nome: "Rastreador" });
  }
  if (linhas.length) {
    const { error } = await sb.from("sos_posicoes").insert(linhas);
    if (error) return Response.json({ erro: error.message }, { status: 500 });
  }
  return Response.json({ ok: true, gravadas: linhas.length, ligadas_a_chamado: linhas.filter((l) => l.chamado_id).length, ignoradas: ignorados });
});
