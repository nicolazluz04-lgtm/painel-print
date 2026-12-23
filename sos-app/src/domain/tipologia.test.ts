import { describe, expect, it } from "vitest";
import { desenhoDaTipologia, desenhoDoModelo } from "./tipologia";

describe("tipologia", () => {
  it("modelos reais das O.S. do painel antigo", () => {
    expect(desenhoDoModelo("19.360 Ctc 4X2", "Volkswagen")).toBe("cavalo");
    expect(desenhoDoModelo("Volkswagen - 19-360 Constellat. Tractor (Diesel)(E5)")).toBe("cavalo");
    expect(desenhoDoModelo("Scania - P-360 A 4X2 2P (Diesel) (E5)")).toBe("cavalo");
    expect(desenhoDoModelo("Scania - G370 A4X2")).toBe("cavalo");
    expect(desenhoDoModelo("Mercedes-Benz Actros 2045")).toBe("cavalo");
    expect(desenhoDoModelo("FH 540", "Volvo")).toBe("cavalo");
    expect(desenhoDoModelo("Volvo Vm 290 6X2 R")).toBe("caminhao");
    expect(desenhoDoModelo("Atego 2430")).toBe("caminhao");
    expect(desenhoDoModelo("Delivery 11.180")).toBe("toco");
    expect(desenhoDoModelo("Volkswagen 13.190 Worker")).toBe("toco");
    expect(desenhoDoModelo("Atego 1719")).toBe("toco");
    expect(desenhoDoModelo("Constellation 24.280")).toBe("caminhao");
    expect(desenhoDoModelo("Volvo VM 270 4x2")).toBe("toco");
    expect(desenhoDoModelo("Accelo 1016")).toBe("toco");
    expect(desenhoDoModelo("Sprinter", "Mercedes-Benz")).toBe("van");
    expect(desenhoDoModelo("Daily 35-150")).toBe("van");
    expect(desenhoDoModelo("Semirreboque baú")).toBe("carreta");
    expect(desenhoDoModelo("Constellation guincho")).toBe("guincho");
    expect(desenhoDoModelo("")).toBeNull();
    expect(desenhoDoModelo("XYZ")).toBeNull();
  });
  it("tipologia gravada no painel antigo", () => {
    expect(desenhoDaTipologia("cavalo")).toBe("cavalo");
    expect(desenhoDaTipologia("truck")).toBe("caminhao");
    expect(desenhoDaTipologia("Toco")).toBe("toco");
    expect(desenhoDaTipologia("Van")).toBe("van");
    expect(desenhoDaTipologia("carreta")).toBe("carreta");
    expect(desenhoDaTipologia("")).toBeNull();
  });
});
