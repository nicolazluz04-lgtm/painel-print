// Consulta uma placa na Sascar (SasIntegra) para a abertura de O.S.: devolve o MODELO (e a marca) e o KM (odômetro).
// Quem pode: qualquer pessoa cadastrada e ativa na Gestão SOS (o banco confere: sos_membro()).
// Credenciais Sascar: Vault do banco (sascar_user / sascar_password), lidas por sascar_creds() — só o service_role.
// POST { placa }  →  { encontrado, placa, modelo, marca, km, km_em, fonte: "sascar" }
// A lista de veículos (com o modelo) fica em cache na tabela sos_sascar_frota por 24 h.
import { barrar, comoUsuario, json, servico } from "../_sos/http.ts";
import { dataSascar, envelope, faltaSoap, itensDaResposta, kmDasPosicoes, normalizarPlacaSascar, veiculoDoItem, WS_SASCAR, type VeiculoSascar } from "../_sos/sascar.ts";

const VALIDADE_CACHE_MS = 24 * 3600_000;
const INTERVALO_RECARGA_MS = 30 * 60_000;

async function soap(metodo: string, campos: Record<string, string | number>) {
  const r = await fetch(WS_SASCAR, { method: "POST", headers: { "content-type": "text/xml;charset=UTF-8", SOAPAction: "" }, body: envelope(metodo, campos), signal: AbortSignal.timeout(20_000) });
  const t = await r.text();
  if (!r.ok) throw new Error(`Sascar respondeu ${r.status}${faltaSoap(t) ? ": " + faltaSoap(t).slice(0, 160) : ""}`);
  return itensDaResposta(t);
}

/** Lista completa de veículos da conta (paginada pelo último idVeiculo). */
async function listaDeVeiculos(usuario: string, senha: string): Promise<VeiculoSascar[]> {
  const todos = new Map<string, VeiculoSascar>();
  let ultimo = 0;
  for (let pagina = 0; pagina < 10; pagina++) {
    const itens = await soap("obterVeiculosJson", { usuario, senha, quantidade: 1000, idVeiculo: ultimo })
      .catch(() => soap("obterVeiculos", { usuario, senha, quantidade: 1000, idVeiculo: ultimo }));
    const vs = itens.map(veiculoDoItem).filter((v): v is VeiculoSascar => !!v);
    vs.forEach((v) => todos.set(v.placa, v));
    const maior = Math.max(0, ...vs.map((v) => v.id_veiculo ?? 0));
    if (itens.length < 1000 || maior <= ultimo) break;
    ultimo = maior;
  }
  return [...todos.values()];
}

Deno.serve(async (req) => {
  const p = barrar(req); if (p) return p;
  if (req.method !== "POST") return json(req, { erro: "Método não permitido." }, 405);
  const membro = await comoUsuario(req).rpc("sos_membro");
  if (membro.data !== true) return json(req, { erro: "Entre na Gestão SOS para consultar a Sascar." }, 403);

  const b = await req.json().catch(() => ({}));
  const placa = normalizarPlacaSascar(b.placa);
  if (!/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(placa)) return json(req, { erro: "Placa inválida." }, 400);

  const sb = servico();
  const cred = await sb.rpc("sascar_creds").single<{ usuario: string; senha: string }>();
  if (cred.error || !cred.data?.usuario || !cred.data?.senha) return json(req, { erro: "Credenciais da Sascar não cadastradas no Vault (sascar_user / sascar_password)." }, 503);
  const { usuario, senha } = cred.data;

  try {
    // 1) modelo: cache; recarrega a lista quando venceu ou quando a placa não está nela (no máximo a cada 30 min)
    let cad = (await sb.from("sos_sascar_frota").select("*").eq("placa", placa).maybeSingle()).data as (VeiculoSascar & { atualizado_em: string }) | null;
    const venceu = !cad || Date.now() - Date.parse(cad.atualizado_em) > VALIDADE_CACHE_MS;
    if (venceu) {
      const recente = (await sb.from("sos_sascar_frota").select("atualizado_em").order("atualizado_em", { ascending: false }).limit(1).maybeSingle()).data;
      if (cad || !recente || Date.now() - Date.parse(recente.atualizado_em) > INTERVALO_RECARGA_MS) {
        const lista = await listaDeVeiculos(usuario, senha);
        const agora = new Date().toISOString();
        for (let i = 0; i < lista.length; i += 500) {
          await sb.from("sos_sascar_frota").upsert(lista.slice(i, i + 500).map((v) => ({ ...v, atualizado_em: agora })));
        }
        cad = lista.find((v) => v.placa === placa) ? { ...lista.find((v) => v.placa === placa)!, atualizado_em: agora } : null;
      }
    }
    if (!cad) return json(req, { encontrado: false, placa, fonte: "sascar" });

    // 2) KM: odômetro mais recente das posições das últimas 48 h (consulta de histórico: não consome a fila de posições)
    let leitura = null;
    if (cad.id_veiculo) {
      const fim = new Date(), ini = new Date(fim.getTime() - 48 * 3600_000);
      const posicoes = await soap("obterPacotePosicaoHistorico", { usuario, senha, dataInicio: dataSascar(ini), dataFinal: dataSascar(fim), idVeiculo: cad.id_veiculo }).catch(() => []);
      leitura = kmDasPosicoes(posicoes);
    }
    return json(req, { encontrado: true, placa, modelo: cad.modelo, marca: cad.marca, km: leitura?.km ?? null, km_em: leitura?.em ?? null, fonte: "sascar" });
  } catch (e) {
    return json(req, { erro: `Não foi possível consultar a Sascar agora (${(e as Error).message}).` }, 502);
  }
});
