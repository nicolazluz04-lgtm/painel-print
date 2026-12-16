import { useState } from "react";
import { NIVEIS } from "../domain/alertas";
import { NOME_SITUACAO } from "../domain/regras";
import { useSOS } from "../data/store";
import type { Filtros } from "../lib/visao";

type Campo = "filial" | "atendente" | "situacao" | "tipo" | "nivel" | "placa" | "periodo" | "todos";

export function BarraFiltros({ f, mudar, limpar, campos = ["filial", "atendente", "situacao", "tipo", "nivel", "periodo", "placa"], extra }:
  { f: Filtros; mudar: (p: Partial<Filtros>) => void; limpar: () => void; campos?: Campo[]; extra?: React.ReactNode }) {
  const { dados, eu } = useSOS();
  const tem = (c: Campo) => campos.includes(c);
  const ativos = Object.entries(f).filter(([k, v]) => v && k !== "todos").length;
  const [aberta, setAberta] = useState(false);
  return (
    <div className="barra-filtros" role="search">
      <button type="button" className="btn btn-sec btn-filtros" aria-expanded={aberta} onClick={() => setAberta(!aberta)}>☷ Filtros{ativos ? ` (${ativos})` : ""}</button>
      <div className={`filtros-caixa${aberta ? " aberta" : ""}`}>
      {tem("filial") && eu.perfil !== "filial" && (
        <select aria-label="Filial" value={f.filial} onChange={(e) => mudar({ filial: e.target.value })}>
          <option value="">Todas as filiais</option>
          {dados.filiais.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
        </select>
      )}
      {tem("atendente") && (
        <select aria-label="Atendente" value={f.atendente} onChange={(e) => mudar({ atendente: e.target.value })}>
          <option value="">Todos os atendentes</option>
          <option value="_sem">Sem responsável</option>
          {dados.usuarios.filter((u) => u.atendente).map((u) => <option key={u.id} value={u.id}>● {u.nome}</option>)}
        </select>
      )}
      {tem("situacao") && (
        <select aria-label="Status" value={f.situacao} onChange={(e) => mudar({ situacao: e.target.value })}>
          <option value="">Status: em aberto</option>
          {Object.entries(NOME_SITUACAO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      )}
      {tem("nivel") && (
        <select aria-label="Alerta" value={f.nivel} onChange={(e) => mudar({ nivel: e.target.value })}>
          <option value="">Todos os alertas</option>
          {NIVEIS.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}
        </select>
      )}
      {tem("tipo") && (
        <select aria-label="Tipo de veículo" value={f.tipo} onChange={(e) => mudar({ tipo: e.target.value })}>
          <option value="">Todos os tipos</option>
          {dados.tipos_veiculo.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </select>
      )}
      {tem("periodo") && (
        <span className="periodo">
          <input type="date" aria-label="Aberto a partir de" value={f.de} onChange={(e) => mudar({ de: e.target.value })} />
          <span>a</span>
          <input type="date" aria-label="Aberto até" value={f.ate} onChange={(e) => mudar({ ate: e.target.value })} />
        </span>
      )}
      {tem("placa") && (
        <input type="search" className="filtro-placa" placeholder="Placa" aria-label="Placa" value={f.placa} onChange={(e) => mudar({ placa: e.target.value.toUpperCase() })} />
      )}
      {tem("todos") && (
        <label className="check"><input type="checkbox" checked={f.todos} onChange={(e) => mudar({ todos: e.target.checked })} /> Incluir encerrados</label>
      )}
      </div>
      {ativos > 0 && <button className="btn btn-link" onClick={limpar}>Limpar filtros ({ativos})</button>}
      {extra}
    </div>
  );
}
