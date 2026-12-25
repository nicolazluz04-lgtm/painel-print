// Barra de progresso do atendimento com horários cravados e o tempo de cada trecho colorido pelo prazo.
import { FASES_CARD } from "../domain/regras";
import { corDoPrazo, NOME_TRECHO, prazoDaFase, type Marcos, type PrazosEtapa } from "../domain/campo";
import { formatarDuracao } from "../domain/alertas";

export function BarraAtendimento({ m, prazos }: { m: Marcos; prazos: PrazosEtapa }) {
  const hora = (t: number) => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return (
    <ol className="barra-atend" aria-label="Progresso do atendimento">
      {FASES_CARD.map((f, i) => {
        const feito = m.em[i] != null && i <= m.fase;
        const trecho = i < 4 ? m.trechoMin[i] : null;
        const prazo = i < 4 ? prazoDaFase(prazos, i) : null;
        const cor = trecho != null && prazo ? corDoPrazo(trecho, prazo) : "";
        return (
          <li key={f.id} className={`ba-passo${feito ? " feito" : ""}${i === m.fase ? " atual" : ""}`}>
            <span className="ba-bola">{feito && i < m.fase ? "✓" : i + 1}</span>
            <span className="ba-nome">{f.nome}</span>
            <span className="ba-hora">{feito ? hora(m.em[i]!) : "—"}</span>
            {i < 4 && (
              <span className={`ba-trecho ${cor}${i === m.fase && m.pausadoDesde ? " pausa" : ""}`} title={`${NOME_TRECHO[i]} · prazo ${prazo} min`}>
                {trecho != null ? `${i === m.fase && m.pausadoDesde ? "⏸ " : ""}${formatarDuracao(Math.round(trecho))} / ${formatarDuracao(prazo!)}` : `prazo ${formatarDuracao(prazo!)}`}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
