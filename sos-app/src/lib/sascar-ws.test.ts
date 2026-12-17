// Leitura das respostas da Sascar usada pela Edge Function sos-sascar-veiculo.
import { describe, expect, it } from "vitest";
import { dataSascar, envelope, itensDaResposta, kmDasPosicoes, veiculoDoItem } from "../../../supabase/functions/_sos/sascar";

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
