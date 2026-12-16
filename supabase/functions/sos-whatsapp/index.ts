// Envia pela API oficial do WhatsApp Business (Meta Cloud API) as notificações com status "pendente".
// Só existem notificações "pendente" quando o supervisor ativa a integração (sos_config.whatsapp_ativo);
// sem isso o banco grava "nao_configurado" e nada é enviado.
// Segredos (Edge Function secrets): WHATSAPP_TOKEN, WHATSAPP_PHONE_ID, SOS_CRON_TOKEN.
// Disparo: pg_cron (a cada minuto) com o cabeçalho x-cron-token, ou manualmente pelo mesmo caminho.
// Observação: fora da janela de 24 h de conversa a Meta exige mensagem de modelo (template) aprovada;
// defina WHATSAPP_TEMPLATE (nome do modelo com um parâmetro de texto) para usar o modo modelo.
import { iguais, servico } from "../_sos/http.ts";

Deno.serve(async (req) => {
  const token = Deno.env.get("WHATSAPP_TOKEN") ?? "", phoneId = Deno.env.get("WHATSAPP_PHONE_ID") ?? "";
  if (!iguais(req.headers.get("x-cron-token") ?? "", Deno.env.get("SOS_CRON_TOKEN") ?? "")) return new Response("forbidden", { status: 403 });
  const sb = servico();
  const { data: fila } = await sb.from("sos_notificacoes").select("*").eq("status", "pendente").order("criado_em").limit(50);
  if (!fila?.length) return Response.json({ ok: true, enviados: 0 });
  if (!token || !phoneId) {
    await sb.from("sos_notificacoes").update({ status: "erro", detalhe: "WHATSAPP_TOKEN/WHATSAPP_PHONE_ID não configurados na função." }).in("id", fila.map((n) => n.id));
    return Response.json({ ok: false, erro: "integração sem credenciais" }, { status: 500 });
  }
  const modelo = Deno.env.get("WHATSAPP_TEMPLATE");
  let enviados = 0;
  for (const n of fila) {
    const destinos = String(n.destino).split(/[,;\s]+/).map((d) => d.replace(/\D/g, "")).filter((d) => d.length >= 10);
    if (!destinos.length) { await sb.from("sos_notificacoes").update({ status: "erro", detalhe: "Sem número de destino." }).eq("id", n.id); continue; }
    const falhas: string[] = [];
    for (const para of destinos) {
      const corpo = modelo
        ? { messaging_product: "whatsapp", to: para, type: "template", template: { name: modelo, language: { code: "pt_BR" }, components: [{ type: "body", parameters: [{ type: "text", text: n.mensagem }] }] } }
        : { messaging_product: "whatsapp", to: para, type: "text", text: { body: n.mensagem } };
      const r = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(corpo) });
      if (!r.ok) falhas.push(`${para}: ${r.status} ${(await r.text()).slice(0, 160)}`);
    }
    await sb.from("sos_notificacoes").update(falhas.length ? { status: "erro", detalhe: falhas.join(" | ") } : { status: "enviado", detalhe: `Enviado a ${destinos.length} número(s).` }).eq("id", n.id);
    if (!falhas.length) enviados++;
  }
  return Response.json({ ok: true, enviados });
});
