import { useState } from "react";
import { Vazio } from "../components/ui";
import { NOME_EVENTO } from "../domain/regras";
import type { Notificacao } from "../domain/tipos";
import { useSOS } from "../data/store";
import { dataHora } from "../lib/formato";

const STATUS: Record<Notificacao["status"], string> = {
  nao_configurado: "NÃO ENVIADA · integração não configurada", pendente: "Na fila de envio", enviado: "Enviada", erro: "Falha no envio",
};

export function Notificacoes() {
  const { dados, arm } = useSOS();
  const [status, setStatus] = useState("");
  const lista = dados.notificacoes.filter((n) => !status || n.status === status);
  const cfg = dados.config;
  return (
    <div className="pagina">
      <div className="pagina-topo"><h1>WhatsApp e notificações</h1></div>
      <section className={`estado-integracao ${cfg.whatsapp_ativo && arm.modo === "supabase" ? "ativa" : "inativa"}`}>
        <strong>WhatsApp Business: {arm.modo === "demo" ? "indisponível no modo demonstração" : cfg.whatsapp_ativo ? "ativado" : "não configurado"}</strong>
        <p>{arm.modo === "demo" || !cfg.whatsapp_ativo
          ? "Os eventos abaixo são registrados, mas nenhuma mensagem é enviada. Para enviar de verdade, publique a função sos-whatsapp com o token da API oficial do WhatsApp Business (Meta) e ative em Configurações."
          : "Mensagens na fila são enviadas pela função sos-whatsapp. O status de cada uma vem da resposta da API do WhatsApp."}</p>
        <p>Eventos monitorados: {cfg.whatsapp_eventos.map((e) => NOME_EVENTO[e]).join(" · ") || "nenhum"}</p>
      </section>
      <div className="barra-filtros">
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todos os status</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      {lista.length ? (
        <div className="tabela-rolagem"><table className="tabela">
          <thead><tr><th>Quando</th><th>Evento</th><th>Chamado</th><th>Mensagem</th><th>Destino</th><th>Status</th></tr></thead>
          <tbody>{lista.map((n) => {
            const c = dados.chamados.find((x) => x.id === n.chamado_id);
            return (
              <tr key={n.id}><td>{dataHora(n.criado_em)}</td><td>{NOME_EVENTO[n.evento] ?? n.evento}</td>
                <td>{c ? <a href={`#/chamados/${c.id}`}>#{c.numero}</a> : "—"}</td><td>{n.mensagem}</td><td>{n.destino || "—"}</td>
                <td><span className={`status-notif st-${n.status}`} title={n.detalhe}>{STATUS[n.status]}</span></td></tr>
            );
          })}</tbody>
        </table></div>
      ) : <Vazio>Nenhuma notificação registrada.</Vazio>}
    </div>
  );
}
