// Consulta uma placa para a abertura de O.S.
//  · KM e local: odômetro e posição da Sascar gravados a cada ~2 min pelo sincronismo (kv sascar_pos/main).
//    Não consome a fila de posições da Sascar e responde na hora.
//  · Modelo e marca: a conta da Sascar NÃO informa (o campo "descricao" é o rastreador). Vêm do cadastro de veículos
//    da Gestão SOS; sem cadastro, do último chamado da placa; sem chamado, da última O.S. do painel antigo.
//  · Tipologia (figura do card): a da última O.S. da placa no painel antigo; a tela completa pelo cadastro e pelo modelo.
//  · "Está na Sascar": lista de veículos da conta (cache de 24 h em sos_sascar_frota; credenciais no Vault).
// Quem pode: qualquer pessoa cadastrada e ativa na Gestão SOS (sos_membro()).
// POST { placa } → { encontrado, na_sascar, placa, modelo, marca, modelo_fonte, tipologia, km, km_em, cidade, uf, lat, lng, fonte }
import { barrar, comoUsuario, json, servico } from "../_sos/http.ts";
import { envelope, faltaSoap, itensDaResposta, normalizarPlacaSascar, posicaoDoPainel, veiculoDoItem, WS_SASCAR, type VeiculoSascar } from "../_sos/sascar.ts";

const VALIDADE_CACHE_MS = 24 * 3600_000;
const INTERVALO_RECARGA_MS = 30 * 60_000;
type SB = ReturnType<typeof servico>;

async function listaDeVeiculos(usuario: string, senha: string): Promise<VeiculoSascar[]> {
  const todos = new Map<string, VeiculoSascar>();
  let ultimo = 0;
  for (let pagina = 0; pagina < 10; pagina++) {
    const r = await fetch(WS_SASCAR, { method: "POST", headers: { "content-type": "text/xml;charset=UTF-8", SOAPAction: "" },
      body: envelope("obterVeiculosJson", { usuario, senha, quantidade: 1000, idVeiculo: ultimo }), signal: AbortSignal.timeout(25_000) });
    const t = await r.text();
    if (!r.ok) throw new Error(`Sascar respondeu ${r.status}${faltaSoap(t) ? ": " + faltaSoap(t).slice(0, 160) : ""}`);
    const itens = itensDaResposta(t);
    const vs = itens.map(veiculoDoItem).filter((v): v is VeiculoSascar => !!v);
    vs.forEach((v) => { if (!todos.has(v.placa)) todos.set(v.placa, v); });
    const maior = Math.max(0, ...vs.map((v) => v.id_veiculo ?? 0));
    if (itens.length < 1000 || maior <= ultimo) break;
    ultimo = maior;
  }
  return [...todos.values()];
}

/** A placa está na conta da Sascar? (cache; recarrega no máximo a cada 30 min). Falha da Sascar não impede a consulta. */
async function naSascar(sb: SB, placa: string): Promise<boolean | null> {
  const cad = (await sb.from("sos_sascar_frota").select("atualizado_em").eq("placa", placa).maybeSingle()).data;
  if (cad && Date.now() - Date.parse(cad.atualizado_em) < VALIDADE_CACHE_MS) return true;
  const recente = (await sb.from("sos_sascar_frota").select("atualizado_em").order("atualizado_em", { ascending: false }).limit(1).maybeSingle()).data;
  if (!cad && recente && Date.now() - Date.parse(recente.atualizado_em) < INTERVALO_RECARGA_MS) return false;
  const cred = await sb.rpc("sascar_creds").single<{ usuario: string; senha: string }>();
  if (cred.error || !cred.data?.usuario) return cad ? true : null;
  try {
    const lista = await listaDeVeiculos(cred.data.usuario, cred.data.senha);
    const agora = new Date().toISOString();
    for (let i = 0; i < lista.length; i += 500) await sb.from("sos_sascar_frota").upsert(lista.slice(i, i + 500).map((v) => ({ ...v, atualizado_em: agora })));
    return lista.some((v) => v.placa === placa);
  } catch { return cad ? true : null; }
}

async function modeloDaPlaca(sb: SB, placa: string): Promise<{ modelo: string; marca: string; fonte: string }> {
  const v = (await sb.from("sos_veiculos").select("modelo_id, marca_id").eq("placa", placa).maybeSingle()).data;
  if (v?.modelo_id || v?.marca_id) {
    const mod = v.modelo_id ? (await sb.from("sos_modelos").select("nome, marca_id").eq("id", v.modelo_id).maybeSingle()).data : null;
    const marcaId = mod?.marca_id ?? v.marca_id;
    const marca = marcaId ? (await sb.from("sos_marcas").select("nome").eq("id", marcaId).maybeSingle()).data?.nome ?? "" : "";
    if (mod?.nome || marca) return { modelo: mod?.nome ?? "", marca, fonte: "cadastro" };
  }
  const ch = (await sb.from("sos_chamados").select("modelo, marca").eq("placa", placa).neq("modelo", "").order("aberto_em", { ascending: false }).limit(1).maybeSingle()).data;
  if (ch?.modelo) return { modelo: ch.modelo, marca: ch.marca ?? "", fonte: "chamado anterior" };
  const os = (await sb.from("kv").select("data").eq("collection", "ordens").eq("data->>placa", placa).order("data->>data", { ascending: false }).limit(1).maybeSingle()).data;
  const d = (os?.data ?? {}) as { modelo?: string; marca?: string };
  if (d.modelo) return { modelo: String(d.modelo).slice(0, 120), marca: String(d.marca ?? "").slice(0, 80), fonte: "O.S. do painel antigo" };
  return { modelo: "", marca: "", fonte: "" };
}

/** Tipologia da última O.S. da placa no painel antigo (cavalo, truck, van, carreta), para a figura do card. */
async function tipologiaDoPainelAntigo(sb: SB, placa: string): Promise<string> {
  const os = (await sb.from("kv").select("data").eq("collection", "ordens").eq("data->>placa", placa).neq("data->>tipo_veiculo", "").order("data->>data", { ascending: false }).limit(1).maybeSingle()).data;
  return String((os?.data as { tipo_veiculo?: string } | undefined)?.tipo_veiculo ?? "").slice(0, 40);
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
  try {
    const kv = (await sb.from("kv").select("data").eq("collection", "sascar_pos").eq("id", "main").maybeSingle()).data;
    const pos = posicaoDoPainel(((kv?.data as { data?: Record<string, Record<string, unknown>> } | null)?.data ?? {})[placa]);
    const [mod, conta, tipologia] = await Promise.all([modeloDaPlaca(sb, placa), pos ? Promise.resolve(true) : naSascar(sb, placa), tipologiaDoPainelAntigo(sb, placa).catch(() => "")]);
    return json(req, {
      encontrado: !!pos || conta === true || !!mod.modelo, na_sascar: !!pos || conta === true, placa,
      modelo: mod.modelo, marca: mod.marca, modelo_fonte: mod.fonte, tipologia,
      km: pos?.km ?? null, km_em: pos?.em || null, cidade: pos?.cidade ?? "", uf: pos?.uf ?? "", lat: pos?.lat ?? null, lng: pos?.lng ?? null,
      fonte: "sascar",
    });
  } catch (e) {
    return json(req, { erro: `Não foi possível consultar a Sascar agora (${(e as Error).message}).` }, 502);
  }
});
