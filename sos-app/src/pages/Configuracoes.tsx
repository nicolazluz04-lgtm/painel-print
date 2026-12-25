import { useState } from "react";
import { Campo, Confirmar } from "../components/ui";
import { validarLimites } from "../domain/alertas";
import { NOME_EVENTO } from "../domain/regras";
import type { Config, EventoNotificacao } from "../domain/tipos";
import { reiniciarDemo } from "../data/demo";
import { METAS_PADRAO, metasDe, type Metas } from "../lib/kpis";
import { NOME_PRAZO, prazosDe, type PrazosEtapa } from "../domain/campo";
import { useSOS } from "../data/store";

export function Configuracoes() {
  const { dados, salvarConfig, avisar, arm } = useSOS();
  const [cfg, setCfg] = useState<Config>(dados.config);
  const [erro, setErro] = useState("");
  const [reiniciar, setReiniciar] = useState(false);
  const set = (p: Partial<Config>) => setCfg({ ...cfg, ...p });
  const metas = metasDe(cfg);
  const prazos = prazosDe(cfg);

  async function salvar() {
    const e = validarLimites(cfg);
    if (e) return setErro(e);
    if (!(cfg.justificativa_max_min > 0)) return setErro("O prazo máximo da justificativa precisa ser maior que zero.");
    if (Object.values(metas).some((v) => !(v > 0))) return setErro("As metas precisam ser maiores que zero.");
    if (metas.sla_pct > 100 || metas.disponibilidade_pct > 100) return setErro("Metas em % vão até 100.");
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
        <h2>Automação</h2>
        <label className="check"><input type="checkbox" aria-label="Distribuição automática" checked={cfg.distribuicao_automatica} onChange={(e) => set({ distribuicao_automatica: e.target.checked })} />
          Distribuição automática: chamado aberto sem responsável vai sozinho para o atendente com menos chamados em andamento</label>
        <p className="sub">O Dashboard também calcula os indicadores, acende o farol de cada meta e mostra sugestões automáticas (com botão para aplicar).</p>
      </section>

      <section className="bloco">
        <h2>Metas dos indicadores</h2>
        <p className="sub">Verde: dentro da meta. Amarelo: até 25% (ou 5 pontos) fora. Vermelho: além disso.</p>
        <div className="form-grade compacta metas">
          {(Object.keys(METAS_PADRAO) as (keyof Metas)[]).map((m) => (
            <Campo key={m} rotulo={NOME_META[m]}>
              <input type="number" min={0} step="any" aria-label={NOME_META[m]} value={String(metas[m])}
                onChange={(e) => set({ metas: { ...cfg.metas, [m]: Number(e.target.value) } })} /></Campo>
          ))}
        </div>
        <h3>Prazo por etapa (cronômetro do card)</h3>
        <p className="sub">Verde até 80% do prazo, amarelo até 100%, vermelho atrasado. "Aguardando peça/terceiro" pausa o cronômetro do reparo.</p>
        <div className="form-grade compacta metas">
          {(Object.keys(NOME_PRAZO) as (keyof PrazosEtapa)[]).map((m) => (
            <Campo key={m} rotulo={NOME_PRAZO[m]}>
              <input type="number" min={1} step={1} aria-label={NOME_PRAZO[m]} value={String(prazos[m])}
                onChange={(e) => set({ metas: { ...cfg.metas, [m]: Math.round(Number(e.target.value)) } })} /></Campo>
          ))}
        </div>
        <button type="button" className="btn btn-link" onClick={() => set({ metas: {} })}>Voltar às metas sugeridas</button>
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

const NOME_META: Record<keyof Metas, string> = {
  resposta_min: "Tempo de resposta (min)", chegada_h: "Tempo até o atendimento no local (h)", liberar_h: "Tempo até liberar (h)",
  sla_pct: "Liberados no prazo (%)", reincidencia_pct: "Reincidência máxima (%)", disponibilidade_pct: "Disponibilidade da frota (%)", criticos_pct: "Chamados que ficaram críticos, máximo (%)",
};
