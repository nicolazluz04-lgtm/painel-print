import { useState } from "react";
import { Campo, Confirmar } from "../components/ui";
import { validarLimites } from "../domain/alertas";
import { NOME_EVENTO } from "../domain/regras";
import type { Config, EventoNotificacao } from "../domain/tipos";
import { reiniciarDemo } from "../data/demo";
import { useSOS } from "../data/store";

export function Configuracoes() {
  const { dados, salvarConfig, avisar, arm } = useSOS();
  const [cfg, setCfg] = useState<Config>(dados.config);
  const [erro, setErro] = useState("");
  const [reiniciar, setReiniciar] = useState(false);
  const set = (p: Partial<Config>) => setCfg({ ...cfg, ...p });

  async function salvar() {
    const e = validarLimites(cfg);
    if (e) return setErro(e);
    if (!(cfg.justificativa_max_min > 0)) return setErro("O prazo máximo da justificativa precisa ser maior que zero.");
    setErro("");
    try { await salvarConfig(cfg); avisar("ok", "Configurações salvas."); } catch (x) { setErro((x as Error).message); }
  }
  const num = (k: keyof Config) => ({ type: "number", min: 1, step: 1, value: String(cfg[k]), onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ [k]: Math.round(Number(e.target.value)) } as Partial<Config>) });

  return (
    <div className="pagina pagina-form">
      <div className="pagina-topo"><h1>Configurações</h1></div>
      <section className="bloco">
        <h2>Alertas de tempo sem andamento</h2>
        <p className="sub">Minutos sem atualização operacional válida para cada nível. Observações administrativas não zeram o relógio.</p>
        <div className="form-grade compacta limites">
          <Campo rotulo="Atenção a partir de (min)"><input {...num("limite_atencao")} aria-label="Atenção" /></Campo>
          <Campo rotulo="Alerta a partir de (min)"><input {...num("limite_alerta")} aria-label="Alerta" /></Campo>
          <Campo rotulo="Crítico a partir de (min)"><input {...num("limite_critico")} aria-label="Crítico" /></Campo>
        </div>
        <div className="escala-alerta" aria-hidden>
          <span className="nivel-normal">Normal &lt; {cfg.limite_atencao}min</span><span className="nivel-atencao">Atenção</span><span className="nivel-alerta">Alerta ≥ {cfg.limite_alerta}min</span><span className="nivel-critico">Crítico ≥ {cfg.limite_critico}min</span>
        </div>
        <h3>Justificativa de espera</h3>
        <label className="check"><input type="checkbox" checked={cfg.justificativa_suspende} onChange={(e) => set({ justificativa_suspende: e.target.checked })} />
          Justificativa registrada (ex.: aguardando peça) suspende o relógio até o prazo informado</label>
        <Campo rotulo="Prazo máximo de uma justificativa (min)"><input {...num("justificativa_max_min")} aria-label="Prazo máximo" /></Campo>
      </section>

      <section className="bloco">
        <h2>WhatsApp Business</h2>
        {arm.modo === "demo" ? <p className="nota-alerta">Modo demonstração: a integração não pode ser ativada e nenhuma mensagem é enviada.</p> : (
          <p className="nota-info">Para enviar de verdade é preciso publicar a função <code>sos-whatsapp</code> no Supabase com os segredos <code>WHATSAPP_TOKEN</code> e <code>WHATSAPP_PHONE_ID</code> (API oficial da Meta). Sem isso, deixe desativado: as notificações ficam registradas como "não enviadas".</p>
        )}
        <label className="check"><input type="checkbox" disabled={arm.modo === "demo"} checked={cfg.whatsapp_ativo} onChange={(e) => set({ whatsapp_ativo: e.target.checked })} /> Integração ativada</label>
        <Campo rotulo="Números de destino (com DDI e DDD, separados por vírgula)" dica="Ex.: 5511999990000, 5519988887777"><input value={cfg.whatsapp_destinos} onChange={(e) => set({ whatsapp_destinos: e.target.value })} /></Campo>
        <fieldset className="eventos"><legend>Eventos que geram notificação</legend>
          {(Object.keys(NOME_EVENTO) as EventoNotificacao[]).map((ev) => (
            <label key={ev} className="check"><input type="checkbox" checked={cfg.whatsapp_eventos.includes(ev)}
              onChange={(e) => set({ whatsapp_eventos: e.target.checked ? [...cfg.whatsapp_eventos, ev] : cfg.whatsapp_eventos.filter((x) => x !== ev) })} /> {NOME_EVENTO[ev]}</label>
          ))}
        </fieldset>
      </section>

      <section className="bloco">
        <h2>GPS e rastreadores</h2>
        <label className="check"><input type="checkbox" checked={cfg.gps_ativo} disabled={arm.modo === "demo"} onChange={(e) => set({ gps_ativo: e.target.checked })} /> Rastreadores integrados (posições chegam pela função sos-gps)</label>
        <p className="sub">Hoje o mapa usa: o local informado na abertura, a localização enviada pelo celular da equipe SOS (botão "Enviar minha localização") e, quando integrados, os rastreadores. Integração: o rastreador (ou a plataforma dele) envia <code>POST /functions/v1/sos-gps</code> com <code>{`{ placa, lat, lng, data }`}</code> e o cabeçalho <code>x-gps-token</code>.</p>
      </section>

      {erro && <p className="erro-texto" role="alert">{erro}</p>}
      <div className="form-acoes"><button className="btn btn-pri" onClick={salvar}>Salvar configurações</button></div>

      {arm.modo === "demo" && (
        <section className="bloco">
          <h2>Dados de demonstração</h2>
          <p className="sub">Apaga tudo o que foi feito neste navegador e recria os dados fictícios (com horários a partir de agora).</p>
          <button className="btn btn-perigo-sec" onClick={() => setReiniciar(true)}>Restaurar dados de exemplo</button>
          {reiniciar && <Confirmar texto="Restaurar os dados de exemplo? O que foi registrado no modo demonstração será perdido." aoFechar={() => setReiniciar(false)}
            aoConfirmar={() => { reiniciarDemo(); location.reload(); }} />}
        </section>
      )}
    </div>
  );
}
