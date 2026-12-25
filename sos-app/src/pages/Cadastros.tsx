// Cadastros (item 10): telas geradas a partir de uma definição por entidade.
import { useMemo, useState } from "react";
import { Bolinha, Campo, Confirmar, Modal, SeloDemo, Vazio } from "../components/ui";
import { DESENHOS_DISPONIVEIS, VehicleIcon } from "../components/VehicleIcon";
import { NOME_PERFIL, podeEditarCadastros, podeExcluir, podeSolicitarExclusao } from "../domain/permissoes";
import { ModalPedirExclusao } from "../components/PedidoExclusao";
import { formatarPlaca, normalizarPlaca, placaValida } from "../domain/regras";
import type { Colecao, Dados, Desenho } from "../domain/tipos";
import { useSOS } from "../data/store";
import { criarAcesso } from "../data/usuarios";
import { LOGIN_VALIDO } from "../data/supabase";
import { SENHA_DEMO_PADRAO } from "../data/demo";
import { km } from "../lib/formato";
import { irPara } from "../lib/rota";

type Linha = Record<string, unknown> & { id: string };
type Opcoes = (d: Dados) => { v: string; n: string }[];
interface CampoDef { k: string; rotulo: string; tipo: "texto" | "numero" | "select" | "cor" | "bool" | "desenho" | "email" | "tel"; opcoes?: Opcoes; obrigatorio?: boolean; dica?: string; padrao?: unknown; }
interface Def { id: string; col: Colecao; titulo: string; singular: string; campos: CampoDef[]; colunas: { rotulo: string; valor: (r: Linha, d: Dados) => React.ReactNode }[]; filtro?: (r: Linha) => boolean; validar?: (r: Linha, d: Dados) => string | null; }

const op = (col: Colecao, nome = "nome"): Opcoes => (d) => (d[col] as unknown as Linha[]).map((x) => ({ v: x.id, n: String(x[nome]) }));
const nomeDe = (d: Dados, col: Colecao, id: unknown) => (id ? String((d[col] as unknown as Linha[]).find((x) => x.id === id)?.nome ?? "—") : "—");

function corRepetida(r: Linha, d: Dados) {
  if (!r.atendente || r.ativo === false) return null;
  const outro = d.usuarios.find((u) => u.id !== r.id && u.atendente && u.ativo && u.cor.toLowerCase() === String(r.cor).toLowerCase());
  return outro ? `A cor já é usada por ${outro.nome}. Cada atendente precisa de uma cor exclusiva.` : null;
}
const CAMPOS_USUARIO: CampoDef[] = [
  { k: "nome", rotulo: "Nome", tipo: "texto", obrigatorio: true },
  { k: "login", rotulo: "Usuário de acesso", tipo: "texto", obrigatorio: true, dica: "É o que a pessoa digita para entrar. Ex.: ana.souza (minúsculas, sem espaço)." },
  { k: "email", rotulo: "E-mail (opcional)", tipo: "email" },
  { k: "perfil", rotulo: "Perfil", tipo: "select", obrigatorio: true, padrao: "equipe", opcoes: () => Object.entries(NOME_PERFIL).map(([v, n]) => ({ v, n })) },
  { k: "filial_id", rotulo: "Filial (perfil Filial)", tipo: "select", opcoes: op("filiais") },
  { k: "atendente", rotulo: "É atendente (recebe chamados)", tipo: "bool", padrao: true },
  { k: "cor", rotulo: "Cor do atendente", tipo: "cor", padrao: "#2563eb", dica: "Aparece no contorno dos cards e no marcador do mapa." },
  { k: "telefone", rotulo: "Telefone (WhatsApp)", tipo: "tel" },
  { k: "ativo", rotulo: "Ativo", tipo: "bool", padrao: true },
];
const validarUsuario = (r: Linha, d: Dados) => {
  if (!LOGIN_VALIDO.test(String(r.login))) return "Usuário de acesso inválido: use de 3 a 30 letras minúsculas, números, ponto, hífen ou sublinhado, sem espaço nem acento.";
  if (d.usuarios.some((u) => u.id !== r.id && u.login === String(r.login))) return "Já existe uma pessoa com este usuário de acesso.";
  if (r.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(r.email))) return "E-mail inválido.";
  if (r.email && d.usuarios.some((u) => u.id !== r.id && u.email === String(r.email).toLowerCase())) return "Já existe um usuário com este e-mail.";
  if (r.perfil === "filial" && !r.filial_id) return "Usuário de filial precisa ter a filial.";
  return corRepetida(r, d);
};
const COLS_USUARIO: Def["colunas"] = [
  { rotulo: "Nome", valor: (r) => <><Bolinha cor={String(r.cor)} /> {String(r.nome)}</> },
  { rotulo: "Usuário", valor: (r) => <code>{String(r.login ?? "")}</code> },
  { rotulo: "Perfil", valor: (r) => NOME_PERFIL[r.perfil as keyof typeof NOME_PERFIL] },
  { rotulo: "Filial", valor: (r, d) => nomeDe(d, "filiais", r.filial_id) },
  { rotulo: "Atendente", valor: (r) => (r.atendente ? "Sim" : "Não") },
  { rotulo: "Ativo", valor: (r) => (r.ativo ? "Sim" : "Não") },
];

export const DEFINICOES: Def[] = [
  { id: "usuarios", col: "usuarios", titulo: "Usuários", singular: "usuário", campos: CAMPOS_USUARIO, colunas: COLS_USUARIO, validar: validarUsuario },
  { id: "atendentes", col: "usuarios", titulo: "Atendentes", singular: "atendente", campos: CAMPOS_USUARIO, filtro: (r) => !!r.atendente, validar: validarUsuario,
    colunas: [{ rotulo: "Cor", valor: (r) => <span className="amostra-cor" style={{ borderColor: String(r.cor) }}><Bolinha cor={String(r.cor)} /> {String(r.cor)}</span> }, ...COLS_USUARIO.slice(0, 3), COLS_USUARIO[5]] },
  { id: "filiais", col: "filiais", titulo: "Filiais", singular: "filial", campos: [
    { k: "nome", rotulo: "Nome", tipo: "texto", obrigatorio: true }, { k: "cidade", rotulo: "Cidade", tipo: "texto" }, { k: "uf", rotulo: "UF", tipo: "texto" },
    { k: "telefone", rotulo: "Telefone", tipo: "tel" }, { k: "lat", rotulo: "Latitude", tipo: "numero" }, { k: "lng", rotulo: "Longitude", tipo: "numero" }, { k: "ativo", rotulo: "Ativa", tipo: "bool", padrao: true }],
    colunas: [{ rotulo: "Nome", valor: (r) => String(r.nome) }, { rotulo: "Cidade/UF", valor: (r) => `${r.cidade} ${r.uf}` }, { rotulo: "Telefone", valor: (r) => String(r.telefone) }, { rotulo: "Ativa", valor: (r) => (r.ativo ? "Sim" : "Não") }] },
  { id: "motoristas", col: "motoristas", titulo: "Motoristas", singular: "motorista", campos: [
    { k: "nome", rotulo: "Nome", tipo: "texto", obrigatorio: true }, { k: "telefone", rotulo: "Telefone", tipo: "tel" }, { k: "filial_id", rotulo: "Filial", tipo: "select", opcoes: op("filiais") }, { k: "ativo", rotulo: "Ativo", tipo: "bool", padrao: true }],
    colunas: [{ rotulo: "Nome", valor: (r) => String(r.nome) }, { rotulo: "Telefone", valor: (r) => String(r.telefone) }, { rotulo: "Filial", valor: (r, d) => nomeDe(d, "filiais", r.filial_id) }] },
  { id: "veiculos", col: "veiculos", titulo: "Veículos", singular: "veículo", campos: [
    { k: "placa", rotulo: "Placa", tipo: "texto", obrigatorio: true }, { k: "marca_id", rotulo: "Marca", tipo: "select", opcoes: op("marcas") },
    { k: "modelo_id", rotulo: "Modelo", tipo: "select", opcoes: (d) => d.modelos.map((m) => ({ v: m.id, n: `${nomeDe(d, "marcas", m.marca_id)} ${m.nome}` })) },
    { k: "ano", rotulo: "Ano", tipo: "numero" }, { k: "tipo_veiculo_id", rotulo: "Tipo", tipo: "select", opcoes: op("tipos_veiculo"), obrigatorio: true },
    { k: "filial_id", rotulo: "Filial", tipo: "select", opcoes: op("filiais"), obrigatorio: true }, { k: "km", rotulo: "Quilometragem", tipo: "numero" },
    { k: "motorista_id", rotulo: "Motorista", tipo: "select", opcoes: op("motoristas") },
    { k: "situacao", rotulo: "Situação", tipo: "select", padrao: "ativo", opcoes: () => [{ v: "ativo", n: "Ativo" }, { v: "manutencao", n: "Em manutenção" }, { v: "inativo", n: "Inativo" }] }],
    validar: (r, d) => {
      const p = normalizarPlaca(String(r.placa)); r.placa = p;
      if (!placaValida(p)) return "Placa inválida (ex.: ABC1234 ou ABC1D23).";
      if (d.veiculos.some((v) => v.id !== r.id && v.placa === p)) return "Placa já cadastrada.";
      if (r.ano != null && (Number(r.ano) < 1950 || Number(r.ano) > new Date().getFullYear() + 1)) return "Ano inválido.";
      return null;
    },
    colunas: [{ rotulo: "Placa", valor: (r) => <span className="mono forte">{formatarPlaca(String(r.placa))}{r.demo ? <SeloDemo texto="EX" /> : null}</span> },
      { rotulo: "Tipo", valor: (r, d) => <span className="tipo-celula"><VehicleIcon desenho={d.tipos_veiculo.find((t) => t.id === r.tipo_veiculo_id)?.desenho} largura={40} /> {nomeDe(d, "tipos_veiculo", r.tipo_veiculo_id)}</span> },
      { rotulo: "Marca/Modelo", valor: (r, d) => `${nomeDe(d, "marcas", r.marca_id)} ${nomeDe(d, "modelos", r.modelo_id)}` }, { rotulo: "Ano", valor: (r) => String(r.ano ?? "—") },
      { rotulo: "Filial", valor: (r, d) => nomeDe(d, "filiais", r.filial_id) }, { rotulo: "KM", valor: (r) => km(r.km as number) },
      { rotulo: "Motorista", valor: (r, d) => nomeDe(d, "motoristas", r.motorista_id) }, { rotulo: "Situação", valor: (r) => String(r.situacao) }] },
  { id: "marcas", col: "marcas", titulo: "Marcas", singular: "marca", campos: [{ k: "nome", rotulo: "Nome", tipo: "texto", obrigatorio: true }], colunas: [{ rotulo: "Nome", valor: (r) => String(r.nome) }] },
  { id: "modelos", col: "modelos", titulo: "Modelos", singular: "modelo", campos: [
    { k: "marca_id", rotulo: "Marca", tipo: "select", opcoes: op("marcas"), obrigatorio: true }, { k: "nome", rotulo: "Nome", tipo: "texto", obrigatorio: true },
    { k: "tipo_veiculo_id", rotulo: "Tipo de veículo", tipo: "select", opcoes: op("tipos_veiculo") }],
    colunas: [{ rotulo: "Marca", valor: (r, d) => nomeDe(d, "marcas", r.marca_id) }, { rotulo: "Modelo", valor: (r) => String(r.nome) }, { rotulo: "Tipo", valor: (r, d) => nomeDe(d, "tipos_veiculo", r.tipo_veiculo_id) }] },
  { id: "tipos_veiculo", col: "tipos_veiculo", titulo: "Tipos de veículo", singular: "tipo de veículo", campos: [
    { k: "nome", rotulo: "Nome", tipo: "texto", obrigatorio: true }, { k: "desenho", rotulo: "Desenho", tipo: "desenho", padrao: "caminhao" }],
    colunas: [{ rotulo: "Desenho", valor: (r) => <VehicleIcon desenho={r.desenho as Desenho} largura={56} /> }, { rotulo: "Nome", valor: (r) => String(r.nome) }] },
  { id: "tipos_ocorrencia", col: "tipos_ocorrencia", titulo: "Tipos de ocorrência", singular: "tipo de ocorrência", campos: [
    { k: "nome", rotulo: "Nome", tipo: "texto", obrigatorio: true }, { k: "ativo", rotulo: "Ativo", tipo: "bool", padrao: true }],
    colunas: [{ rotulo: "Nome", valor: (r) => String(r.nome) }, { rotulo: "Ativo", valor: (r) => (r.ativo ? "Sim" : "Não") }] },
  { id: "responsaveis", col: "responsaveis", titulo: "Responsáveis", singular: "responsável", campos: [
    { k: "nome", rotulo: "Nome", tipo: "texto", obrigatorio: true }, { k: "cargo", rotulo: "Cargo", tipo: "texto" }, { k: "telefone", rotulo: "Telefone", tipo: "tel" },
    { k: "email", rotulo: "E-mail", tipo: "email" }, { k: "filial_id", rotulo: "Filial", tipo: "select", opcoes: op("filiais") }],
    colunas: [{ rotulo: "Nome", valor: (r) => String(r.nome) }, { rotulo: "Cargo", valor: (r) => String(r.cargo) }, { rotulo: "Filial", valor: (r, d) => nomeDe(d, "filiais", r.filial_id) }, { rotulo: "Telefone", valor: (r) => String(r.telefone) }] },
  { id: "categorias_despesa", col: "categorias_despesa", titulo: "Categorias de despesas", singular: "categoria", campos: [{ k: "nome", rotulo: "Nome", tipo: "texto", obrigatorio: true }], colunas: [{ rotulo: "Nome", valor: (r) => String(r.nome) }] },
];

export function Cadastros({ tipo = "usuarios", id }: { tipo?: string; id?: string }) {
  const { dados, eu } = useSOS();
  const def = DEFINICOES.find((d) => d.id === tipo) ?? DEFINICOES[0];
  const [busca, setBusca] = useState("");
  const linhas = useMemo(() => (dados[def.col] as unknown as Linha[]).filter((r) => (!def.filtro || def.filtro(r))
    && (!busca || Object.values(r).some((v) => String(v ?? "").toLowerCase().includes(busca.toLowerCase())))), [dados, def, busca]);
  const editando = id === "novo" ? {} : id ? (dados[def.col] as unknown as Linha[]).find((r) => r.id === id) : null;
  const pode = podeEditarCadastros(eu, def.col);
  return (
    <div className="pagina">
      <div className="pagina-topo"><h1>Cadastros</h1></div>
      <nav className="abas" aria-label="Cadastros">
        {DEFINICOES.map((d) => <a key={d.id} href={`#/cadastros/${d.id}`} className={d.id === def.id ? "ativo" : ""}>{d.titulo}</a>)}
      </nav>
      <div className="secao-topo">
        <input type="search" placeholder={`Buscar em ${def.titulo.toLowerCase()}`} value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar" />
        {pode && <button className="btn btn-pri" onClick={() => irPara(`cadastros/${def.id}/novo`)}>+ Novo {def.singular}</button>}
      </div>
      {linhas.length ? (
        <div className="tabela-rolagem"><table className="tabela">
          <thead><tr>{def.colunas.map((c) => <th key={c.rotulo}>{c.rotulo}</th>)}</tr></thead>
          <tbody>{linhas.map((r) => (
            <tr key={r.id} className={pode ? "clicavel" : ""} onClick={() => pode && irPara(`cadastros/${def.id}/${r.id}`)}>{def.colunas.map((c) => <td key={c.rotulo}>{c.valor(r, dados)}</td>)}</tr>
          ))}</tbody>
        </table></div>
      ) : <Vazio>Nenhum registro.</Vazio>}
      {editando && pode && <FormCadastro def={def} inicial={editando as Linha} aoFechar={() => irPara(`cadastros/${def.id}`)} />}
    </div>
  );
}

function FormCadastro({ def, inicial, aoFechar }: { def: Def; inicial: Partial<Linha>; aoFechar: () => void }) {
  const { dados, salvarCadastro, excluirCadastro, avisar, arm, eu } = useSOS();
  const novo = !inicial.id;
  const [r, setR] = useState<Linha>(() => {
    const base: Linha = { id: "" };
    def.campos.forEach((c) => { base[c.k] = c.padrao ?? (c.tipo === "bool" ? false : c.tipo === "numero" || c.tipo === "select" ? null : ""); });
    if (def.id === "atendentes") base.atendente = true;
    return { ...base, ...inicial } as Linha;
  });
  const [erro, setErro] = useState("");
  const [excluir, setExcluir] = useState(false);
  const [pedir, setPedir] = useState(false);
  const [senha, setSenha] = useState("");

  async function salvar() {
    setErro("");
    for (const c of def.campos) if (c.obrigatorio && (r[c.k] == null || String(r[c.k]).trim() === "")) return setErro(`Preencha: ${c.rotulo}.`);
    const linha: Linha = { ...r };
    if (typeof linha.email === "string") linha.email = linha.email.trim().toLowerCase();
    if (typeof linha.login === "string") linha.login = linha.login.trim().toLowerCase();
    if (def.col === "usuarios" && !linha.email) linha.email = null;
    const msg = def.validar?.(linha, dados);
    if (msg) return setErro(msg);
    const { id, ...resto } = linha;
    try {
      await salvarCadastro(def.col, novo ? resto : { id, ...resto });
      avisar("ok", `${def.singular[0].toUpperCase()}${def.singular.slice(1)} salvo.`);
      aoFechar();
    } catch (e) { setErro((e as Error).message); }
  }

  return (
    <Modal titulo={`${novo ? "Novo" : "Editar"} ${def.singular}`} aoFechar={aoFechar}
      rodape={<>
        {!novo && podeExcluir(eu) && <button className="btn btn-perigo-sec" onClick={() => setExcluir(true)}>Excluir</button>}
        {!novo && podeSolicitarExclusao(eu) && def.col !== "usuarios" && <button className="btn btn-perigo-sec" onClick={() => setPedir(true)}>Solicitar exclusão</button>}
        <span className="espaco" />
        <button className="btn btn-sec" onClick={aoFechar}>Cancelar</button><button className="btn btn-pri" onClick={salvar}>Salvar</button>
      </>}>
      <div className="form-grade compacta">
        {def.campos.map((c) => {
          const val = r[c.k];
          const set = (v: unknown) => setR({ ...r, [c.k]: v });
          if (c.tipo === "bool") return <label key={c.k} className="check"><input type="checkbox" checked={!!val} onChange={(e) => set(e.target.checked)} /> {c.rotulo}</label>;
          if (c.tipo === "select") return (
            <Campo key={c.k} rotulo={c.rotulo + (c.obrigatorio ? " *" : "")} dica={c.dica}><select value={String(val ?? "")} onChange={(e) => set(e.target.value || null)}>
              <option value="">—</option>{c.opcoes!(dados).map((o) => <option key={o.v} value={o.v}>{o.n}</option>)}</select></Campo>);
          if (c.tipo === "cor") return (
            <Campo key={c.k} rotulo={c.rotulo} dica={c.dica}>
              <div className="linha-cor"><input type="color" value={String(val || "#2563eb")} onChange={(e) => set(e.target.value)} aria-label={c.rotulo} />
                <span className="previa-card" style={{ borderColor: String(val) }}>Prévia do contorno</span>
                <span className="paleta">{["#2563eb", "#16a34a", "#7c3aed", "#ea580c", "#db2777", "#0891b2", "#ca8a04", "#4f46e5", "#be123c", "#0d9488"].map((p) => (
                  <button key={p} type="button" className="paleta-cor" style={{ background: p }} onClick={() => set(p)} aria-label={`Cor ${p}`}
                    disabled={dados.usuarios.some((u) => u.id !== r.id && u.atendente && u.ativo && u.cor.toLowerCase() === p)} />))}</span>
              </div></Campo>);
          if (c.tipo === "desenho") return (
            <Campo key={c.k} rotulo={c.rotulo} largo><div className="escolha-desenho">{DESENHOS_DISPONIVEIS.map((d) => (
              <button type="button" key={d.id} className={val === d.id ? "ativo" : ""} onClick={() => set(d.id)}><VehicleIcon desenho={d.id} largura={64} /><small>{d.nome}</small></button>))}</div></Campo>);
          return (
            <Campo key={c.k} rotulo={c.rotulo + (c.obrigatorio ? " *" : "")} dica={c.dica}>
              <input type={c.tipo === "numero" ? "number" : c.tipo === "email" ? "email" : c.tipo === "tel" ? "tel" : "text"} step="any" value={val == null ? "" : String(val)}
                onChange={(e) => set(c.tipo === "numero" ? (e.target.value === "" ? null : Number(e.target.value)) : c.k === "placa" ? e.target.value.toUpperCase() : e.target.value)} />
            </Campo>);
        })}
      </div>
      {def.col === "usuarios" && (
        <div className="nota-info acesso-box">
          <strong>Acesso ao sistema</strong>
          {novo ? <span>Depois de salvar, abra a pessoa de novo para definir a senha dela.</span> : (<>
            <span>A pessoa entra com o usuário <code>{String(r.login || "—")}</code> e a senha definida aqui. Ninguém mais vê a senha; para trocar, defina uma nova.
              {arm.modo === "demo" && <> Na demonstração, a senha inicial de todos é <code>{SENHA_DEMO_PADRAO}</code>.</>}</span>
            <span className="linha-senha"><input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Nova senha (mín. 8 caracteres)" aria-label="Nova senha" autoComplete="new-password" />
              <button className="btn btn-sec" onClick={async () => { try { await criarAcesso(arm.modo, { id: r.id, login: String(inicial.login ?? "") }, senha); avisar("ok", `Senha de ${String(r.nome)} definida.`); setSenha(""); } catch (e) { setErro((e as Error).message); } }}>Definir senha</button></span>
          </>)}
        </div>
      )}
      {erro && <p className="erro-texto" role="alert">{erro}</p>}
      {pedir && <ModalPedirExclusao alvo={{ tipo: def.col, id: r.id, nome: `${def.singular[0].toUpperCase()}${def.singular.slice(1)}: ${String(r.nome ?? r.placa ?? r.id)}` }} aoFechar={() => setPedir(false)} />}
      {excluir && <Confirmar texto={`Excluir este ${def.singular}? A exclusão fica registrada na auditoria. Registros em uso (por chamados, veículos etc.) não podem ser excluídos — desative-os.`}
        aoFechar={() => setExcluir(false)} aoConfirmar={async () => { try { await excluirCadastro(def.col, r.id); avisar("ok", "Excluído."); aoFechar(); } catch (e) { setErro((e as Error).message); } }} />}
    </Modal>
  );
}
