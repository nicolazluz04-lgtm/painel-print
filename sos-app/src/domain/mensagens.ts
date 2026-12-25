// Mensagem pronta para cada atualização de etapa (aberto, despachada, mecânico chegou, reparo, peça, liberado…),
// para copiar no WhatsApp do motorista, do tráfego ou do cliente. Nada é enviado sozinho.
import { formatarPlaca } from "./regras";
import type { Atualizacao, Chamado } from "./tipos";

export interface ContextoMensagem { filial?: string; ocorrencia?: string; atendente?: string; deslocamentoMin?: number }

const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const dur = (min: number) => (min < 60 ? `${Math.round(min)} min` : `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, "0")}`);
/** Texto livre que a pessoa escreveu no registro, sem as marcações automáticas. */
const obs = (d: string) => {
  const t = d.split(/: /).slice(1).join(": ").trim();
  return /^Status alterado no card/.test(d) ? (d.match(/"[^"]+"(?:[^:]*): (.+)$/)?.[1] ?? "") : t || d;
};

export interface MensagemEtapa { titulo: string; icone: string; texto: string }

export function mensagemDaAtualizacao(a: Atualizacao, c: Chamado, ctx: ContextoMensagem): MensagemEtapa | null {
  const quando = hora(a.criado_em);
  const desdeAbertura = (Date.parse(a.criado_em) - Date.parse(c.aberto_em)) / 60000;
  const veic = `🚛 Placa *${formatarPlaca(c.placa)}*${c.modelo ? ` · ${[c.modelo, c.marca].filter(Boolean).join(" ")}` : ""}`;
  const local = `📍 ${c.local_descricao || ctx.filial || "local a confirmar"}`;
  let titulo = "", icone = "", corpo: string[] = [];
  const e = a.tipo === "atribuicao" ? "atribuicao" : a.tipo === "etapa" ? a.etapa : null;
  switch (e) {
    case "aberto": icone = "🆘"; titulo = "SOS aberto";
      corpo = [veic, local, `🔧 ${ctx.ocorrencia || c.descricao}`, c.descricao && ctx.ocorrencia ? `📝 ${c.descricao}` : "", `Chamado registrado às ${quando}. Já estamos acionando o socorro.`]; break;
    case "equipe_acionada": case "responsavel_atribuido": case "atribuicao": icone = "👷"; titulo = "Responsável definido";
      corpo = [veic, `Seu atendimento está com *${ctx.atendente || "nossa equipe"}* desde ${quando}.`]; break;
    case "deslocamento": {
      icone = "🚐"; titulo = "Viatura a caminho";
      const prev = ctx.deslocamentoMin ? hora(new Date(Date.parse(a.criado_em) + ctx.deslocamentoMin * 60000).toISOString()) : "";
      corpo = [veic, local, `Viatura despachada às ${quando}.`, prev ? `⏱ Previsão de chegada: ~${prev}` : ""]; break;
    }
    case "chegada": icone = "📍"; titulo = "Mecânico chegou ao local";
      corpo = [veic, `O mecânico chegou às ${quando} (${dur(desdeAbertura)} após a abertura) e já está avaliando o veículo.`]; break;
    case "diagnostico": icone = "🔎"; titulo = "Diagnóstico";
      corpo = [veic, `Diagnóstico às ${quando}: ${obs(a.descricao) || "em andamento"}.`]; break;
    case "execucao":
      if (/Peça\/terceiro chegou/.test(a.descricao)) { icone = "▶️"; titulo = "Reparo retomado"; corpo = [veic, `A peça/terceiro chegou e o reparo foi retomado às ${quando}.`]; }
      else { icone = "🔧"; titulo = "Reparo iniciado"; corpo = [veic, `Reparo em andamento desde ${quando}.`, obs(a.descricao) ? `📝 ${obs(a.descricao)}` : ""]; }
      break;
    case "aguardando": icone = "⏸️"; titulo = "Aguardando peça/terceiro";
      corpo = [veic, `Estamos aguardando: ${a.descricao.replace(/^Aguardando peça\/terceiro: /, "").replace(/\s*\(compras\/almoxarifado avisados\)/, "")}.`, "Avisaremos assim que chegar."]; break;
    case "liberado": icone = "✅"; titulo = "Veículo liberado";
      corpo = [veic, `Veículo liberado às ${quando}. Tempo total de atendimento: ${dur(desdeAbertura)}.`, "Boa viagem! 🙏"]; break;
    case "encerrado": icone = "🏁"; titulo = "Atendimento encerrado";
      corpo = [veic, `Atendimento encerrado às ${quando}. Obrigado!`]; break;
    case "cancelado": icone = "❌"; titulo = "Chamado cancelado";
      corpo = [veic, `Chamado cancelado às ${quando}.${obs(a.descricao) ? ` Motivo: ${obs(a.descricao)}` : ""}`]; break;
    default: return null;
  }
  const texto = [`${icone} *${titulo}* · SOS Print OS #${c.numero}`, ...corpo.filter(Boolean)].join("\n");
  return { titulo, icone, texto };
}

/** Link do WhatsApp com a mensagem (para o telefone do motorista, se houver). */
export function linkWhatsApp(texto: string, telefone = "") {
  const f = telefone.replace(/\D/g, "");
  return `https://wa.me/${f.length >= 10 ? (f.startsWith("55") ? f : `55${f}`) : ""}?text=${encodeURIComponent(texto)}`;
}

export async function copiarTexto(texto: string) {
  try { await navigator.clipboard.writeText(texto); } catch {
    const t = document.createElement("textarea"); t.value = texto; document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove();
  }
}
