// Leitura das respostas da Sascar usada pela Edge Function sos-sascar-veiculo.
import { describe, expect, it } from "vitest";
import { dataSascar, envelope, itensDaResposta, kmDasPosicoes, normalizarPlacaSascar, posicaoDoPainel, veiculoDoItem } from "../../../supabase/functions/_sos/sascar";

describe("SasIntegra (Sascar)", () => {
  it("lê itens em JSON escapado", () => {
    const xml = `<soap:Body><ns2:r><return>{&quot;idVeiculo&quot;:77,&quot;placa&quot;:&quot;ABC-1D23&quot;,&quot;modelo&quot;:&quot;FH 540&quot;,&quot;marca&quot;:&quot;Volvo&quot;}</return></ns2:r></soap:Body>`;
    const [v] = itensDaResposta(xml).map(veiculoDoItem);
    expect(v).toEqual({ placa: "ABC1D23", id_veiculo: 77, modelo: "FH 540", marca: "Volvo" });
  });
  it("lê itens em XML e nomes de campo diferentes", () => {
    const xml = `<return><idVeiculo>12</idVeiculo><placa>XYZ9876</placa><descricaoModelo>Atego 2430</descricaoModelo><fabricante>Mercedes-Benz</fabricante></return>`;
    expect(veiculoDoItem(itensDaResposta(xml)[0])).toEqual({ placa: "XYZ9876", id_veiculo: 12, modelo: "Atego 2430", marca: "Mercedes-Benz" });
  });
  it("placa com sufixo de instalação da Sascar (-1, -2) vira a placa normal", () => {
    expect(normalizarPlacaSascar("GBZ0C63-2")).toBe("GBZ0C63");
    expect(normalizarPlacaSascar("fvn5e18-1")).toBe("FVN5E18");
    expect(normalizarPlacaSascar("ABC-1D23")).toBe("ABC1D23");
    expect(veiculoDoItem({ placa: "BZL8E68-3", idVeiculo: 9, descricao: "SASMDT SAT COM TELEMETRIA" })).toEqual({ placa: "BZL8E68", id_veiculo: 9, modelo: "", marca: "" });
  });
  it("posição do sincronismo: KM, data e local; zeros viram vazio", () => {
    expect(posicaoDoPainel({ odometro: 512558, data: "2026-12-18 14:37", cidade: "Guarulhos", uf: "SP", lat: -23.46, lng: -46.49 }))
      .toEqual({ km: 512558, em: "2026-12-18 14:37", cidade: "Guarulhos", uf: "SP", lat: -23.46, lng: -46.49 });
    expect(posicaoDoPainel({ odometro: 0, data: "x", lat: 0, lng: 0 })).toMatchObject({ km: null, lat: null, lng: null });
    expect(posicaoDoPainel(undefined)).toBeNull();
  });
  it("sem modelo informado, devolve vazio (não inventa)", () => {
    expect(veiculoDoItem({ placa: "XYZ9876", idVeiculo: 3 })?.modelo).toBe("");
  });
  it("KM: odômetro da posição mais recente, ignorando zeros", () => {
    const itens = [
      { odometro: "512300", dataPosicao: "2026-12-16 10:00:00" },
      { odometro: "512480.6", dataPosicao: "2026-12-16 18:30:00" },
      { odometro: "0", dataPosicao: "2026-12-16 19:00:00" },
    ];
    expect(kmDasPosicoes(itens)).toEqual({ km: 512481, em: "2026-12-16 18:30:00" });
    expect(kmDasPosicoes([])).toBeNull();
  });
  it("envelope escapa a senha e data no horário de Brasília", () => {
    expect(envelope("obterVeiculos", { usuario: "u", senha: "a<b&c" })).toContain("<senha>a&lt;b&amp;c</senha>");
    expect(dataSascar(new Date("2026-12-17T15:00:00Z"))).toBe("2026-12-17 12:00:00");
  });
});
