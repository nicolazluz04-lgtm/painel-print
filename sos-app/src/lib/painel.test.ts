import { describe, expect, it } from "vitest";
import { mediaMovel, resumirPainel, variacao } from "./painel";
import type { Atualizacao, Chamado, Dados } from "../domain/tipos";

const agora = new Date("2026-12-20T12:00:00");
const ch = (id: string, placa: string, aberto: string, extra: Partial<Chamado> = {}) =>
  ({ id, placa, aberto_em: aberto, etapa: "aberto", filial_id: "f1", tipo_ocorrencia_id: "t1", liberado_em: null, encerrado_em: null, ...extra }) as Chamado;
const et = (chamado_id: string, etapa: Atualizacao["etapa"], criado_em: string) => ({ id: `${chamado_id}-${etapa}`, chamado_id, tipo: "etapa", etapa, criado_em }) as Atualizacao;
const base = { filiais: [{ id: "f1", nome: "São Paulo", cidade: "São Paulo" }], tipos_ocorrencia: [{ id: "t1", nome: "Pneu" }, { id: "t2", nome: "Elétrica" }] } as unknown as Pick<Dados, "filiais" | "tipos_ocorrencia">;

describe("painel", () => {
  it("média móvel e variação", () => {
    expect(mediaMovel([7, 0, 7], 2)).toEqual([7, 3.5, 3.5]);
    expect(variacao(12, 10)).toBeCloseTo(0.2);
    expect(variacao(5, 0)).toBeNull();
  });

  it("tempo por etapa, Pareto, filiais e reincidentes (sem valores)", () => {
    const chamados = [
      ch("a", "ABC1D23", "2026-12-18T08:00:00", { etapa: "liberado", liberado_em: "2026-12-18T18:00:00" }),
      ch("b", "ABC1D23", "2026-12-19T08:00:00", { tipo_ocorrencia_id: "t2" }),
      ch("c", "XYZ9K88", "2026-12-19T09:00:00"),
      ch("x", "OUT0A00", "2026-12-19T09:00:00", { etapa: "cancelado" }),
    ];
    const atualizacoes = [et("a", "deslocamento", "2026-12-18T09:00:00"), et("a", "chegada", "2026-12-18T10:00:00"), et("a", "execucao", "2026-12-18T11:00:00"),
      et("a", "aguardando", "2026-12-18T13:00:00"), et("a", "execucao", "2026-12-18T15:00:00"), et("a", "liberado", "2026-12-18T18:00:00")];
    const r = resumirPainel({ ...base, atualizacoes }, { agora, dias: 30, chamados });
    expect(r.baseEtapas).toBe(1);
    // despacho 1 h, deslocamento 1 h, no local 1 h, reparo 7 h − 2 h de peça = 5 h, aguardando peça 2 h
    expect(r.tempoEtapas.map((e) => e.horas)).toEqual([1, 1, 1, 5, 2]);
    expect(r.pareto.map((p) => [p.nome, p.valor])).toEqual([["Pneu", 2], ["Elétrica", 1]]);
    expect(r.pareto[1].acumulado).toBe(1);
    expect(r.filiais).toEqual([{ id: "f1", nome: "São Paulo", valor: 3 }]);
    expect(r.reincidentes).toEqual([{ placa: "ABC1D23", qtd: 2, ultimoDefeito: "Elétrica", filial: "São Paulo", ultimoEm: "2026-12-19T08:00:00" }]);
  });
});
