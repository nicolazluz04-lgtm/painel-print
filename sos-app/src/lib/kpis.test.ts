import { describe, expect, it } from "vitest";
import { atendenteMenosCarregado, farol, METAS_PADRAO, metasDe, temposOperacao } from "./kpis";
import type { Atualizacao, Chamado, Usuario } from "../domain/tipos";

const agora = new Date("2026-06-30T12:00:00Z");
const h = (x: number) => new Date(agora.getTime() - x * 3_600_000).toISOString();
const ch = (p: Partial<Chamado>) => ({ id: "c", placa: "AAA1A11", etapa: "liberado", aberto_em: h(10), liberado_em: null, encerrado_em: null, atendente_id: null, ...p }) as Chamado;
const at = (p: Partial<Atualizacao>) => ({ id: Math.random().toString(), chamado_id: "c", tipo: "etapa", etapa: null, descricao: "", criado_em: h(0), atendente_id: null, ...p }) as Atualizacao;

describe("KPIs da operação", () => {
  it("farol: verde na meta, amarelo perto, vermelho fora", () => {
    expect(farol(10, 15, true)).toBe("verde");
    expect(farol(18, 15, true)).toBe("amarelo");
    expect(farol(30, 15, true)).toBe("vermelho");
    expect(farol(82, 85, false, true)).toBe("amarelo");
    expect(farol(70, 85, false, true)).toBe("vermelho");
    expect(farol(null, 85, false)).toBe("neutro");
  });
  it("metas: padrão sugerido com as alterações da configuração", () => {
    expect(metasDe({ metas: {} })).toEqual(METAS_PADRAO);
    expect(metasDe({ metas: { liberar_h: 4 } }).liberar_h).toBe(4);
  });
  it("tempo de resposta, chegada, liberação, SLA e chamados que ficaram críticos", () => {
    const c1 = ch({ id: "c1", aberto_em: h(10), liberado_em: h(6) });       // 4 h: no prazo de 6 h
    const c2 = ch({ id: "c2", aberto_em: h(20), liberado_em: h(10) });      // 10 h: fora do prazo
    const atual = [
      at({ chamado_id: "c1", tipo: "atribuicao", atendente_id: "u", criado_em: h(9.75) }), // 15 min
      at({ chamado_id: "c1", etapa: "execucao", criado_em: h(8) }),                        // 2 h até o local
      at({ chamado_id: "c1", etapa: "liberado", criado_em: h(6) }),
      at({ chamado_id: "c2", etapa: "equipe_acionada", criado_em: h(19.5) }),             // 30 min
      at({ chamado_id: "c2", etapa: "chegada", criado_em: h(16) }),                        // 4 h; intervalo de 3,5 h sem andamento → crítico
      at({ chamado_id: "c2", etapa: "liberado", criado_em: h(10) }),
    ];
    const t = temposOperacao(atual, [c1, c2], { agora, dias: 30, metas: METAS_PADRAO, limiteCriticoMin: 120 });
    expect(t.respostaMin).toBeCloseTo(22.5);
    expect(t.chegadaH).toBeCloseTo(3);
    expect(t.liberarH).toBeCloseTo(7);
    expect(t.slaPct).toBe(50);
    expect(t.ficaramCriticos).toBe(1); // c1: maior intervalo de exatos 120 min (não passa do limite); c2: 3,5 h sem andamento
    expect(t.baseCriticos).toBe(2);
  });
  it("distribuição: atendente com menos chamados em andamento", () => {
    const u = (id: string): Usuario => ({ id, nome: id, login: id, email: "", perfil: "equipe", cor: "#000", atendente: true, filial_id: null, telefone: "", ativo: true });
    const cs = [ch({ id: "a", etapa: "execucao", atendente_id: "carlos" }), ch({ id: "b", etapa: "execucao", atendente_id: "carlos" }), ch({ id: "d", etapa: "execucao", atendente_id: "marcos" })];
    expect(atendenteMenosCarregado([u("carlos"), u("marcos"), u("andre")], cs)?.id).toBe("andre");
    expect(atendenteMenosCarregado([u("carlos"), u("marcos")], cs)?.id).toBe("marcos");
    expect(atendenteMenosCarregado([], cs)).toBeNull();
  });
});
