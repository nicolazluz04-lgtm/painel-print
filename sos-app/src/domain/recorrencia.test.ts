import { describe, expect, it } from "vitest";
import { analisarRecorrencia, placasRecorrentes } from "./recorrencia";
import { mensagemDaAtualizacao } from "./mensagens";
import type { Atualizacao, Chamado, TipoOcorrencia } from "./tipos";

const tipos = [{ id: "t1", nome: "Pneu" }, { id: "t2", nome: "Elétrica" }] as TipoOcorrencia[];
const ch = (id: string, placa: string, aberto: string, extra: Partial<Chamado> = {}) =>
  ({ id, numero: 1000, placa, aberto_em: aberto, etapa: "liberado", tipo_ocorrencia_id: "t1", liberado_em: null, encerrado_em: null, sistema_defeito: "", item_defeito: "", ...extra }) as Chamado;
const agora = Date.parse("2026-12-20T12:00:00");

describe("recorrência do mesmo carro", () => {
  it("um chamado só não é recorrência", () => {
    expect(analisarRecorrencia("ABC1D23", [ch("a", "ABC1D23", "2026-12-19T08:00:00")], tipos, agora)).toBeNull();
  });
  it("voltou 2 dias depois de liberado = possível retrabalho (alta)", () => {
    const l = [ch("a", "ABC1D23", "2026-12-10T08:00:00", { liberado_em: "2026-12-10T14:00:00", tipo_ocorrencia_id: "t2" }), ch("b", "ABC1D23", "2026-12-12T14:00:00", { etapa: "aberto" })];
    const r = analisarRecorrencia("ABC1D23", l, tipos, agora, l[1])!;
    expect(r.nivel).toBe("alta");
    expect(r.retornoDias).toBe(2);
    expect(r.recomendacao).toMatch(/retrabalho/);
  });
  it("mesmo sistema repetido e frequência em 30 dias", () => {
    const sis = { sistema_defeito: "Sistema Pneumático", item_defeito: "Válvula" };
    const l = [ch("a", "XYZ9K88", "2026-11-01T08:00:00", { ...sis, liberado_em: "2026-11-01T12:00:00" }), ch("b", "XYZ9K88", "2026-12-01T08:00:00", { ...sis, liberado_em: "2026-12-01T12:00:00" }),
      ch("c", "XYZ9K88", "2026-12-18T08:00:00", { ...sis, etapa: "aberto" }), ch("d", "OUT0A00", "2026-12-18T08:00:00")];
    const r = placasRecorrentes(l, tipos, agora);
    expect(r.map((x) => x.placa)).toEqual(["XYZ9K88"]);
    expect(r[0].mesmoDefeito).toEqual({ nome: "Sistema Pneumático › Válvula", vezes: 3 });
    expect(r[0].nivel).toBe("alta");
    expect(r[0].resumo).toMatch(/2ª vez em 30 dias · 3× o mesmo defeito/);
  });
});

describe("mensagens por etapa", () => {
  const c = ch("a", "ABC1D23", "2026-12-20T08:00:00", { numero: 1042, modelo: "FH 540", marca: "Volvo", local_descricao: "BR-116 km 30" });
  const at = (etapa: Atualizacao["etapa"], hora: string, descricao = "") => ({ id: etapa!, chamado_id: "a", tipo: "etapa", etapa, criado_em: `2026-12-20T${hora}:00`, descricao, usuario_nome: "Carlos" }) as Atualizacao;
  it("mecânico chegou, liberado e previsão de chegada", () => {
    expect(mensagemDaAtualizacao(at("chegada", "09:15"), c, {})!.texto).toMatch(/Mecânico chegou ao local\* · SOS Print OS #1042[\s\S]*ABC-1D23[\s\S]*chegou às 09:15 \(1h15 após a abertura\)/);
    expect(mensagemDaAtualizacao(at("liberado", "11:30"), c, {})!.texto).toMatch(/Veículo liberado[\s\S]*Tempo total de atendimento: 3h30/);
    expect(mensagemDaAtualizacao(at("deslocamento", "08:20"), c, { deslocamentoMin: 90 })!.texto).toMatch(/Previsão de chegada: ~09:50/);
    expect(mensagemDaAtualizacao(at("aguardando", "10:00", "Aguardando peça/terceiro: Peça — Válvula · previsão 12:00 (compras/almoxarifado avisados)"), c, {})!.texto).toMatch(/aguardando: Peça — Válvula · previsão 12:00\./);
  });
});
