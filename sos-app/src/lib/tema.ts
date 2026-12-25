import { useEffect, useState } from "react";

/** Tema visual: "auto" segue o relógio (dia das 6h às 18h), "dia" e "noite" são fixos. */
export type ModoTema = "auto" | "dia" | "noite";
const CHAVE = "sos-tema";
export const NOME_TEMA: Record<ModoTema, string> = { auto: "Automático (pelo horário)", dia: "Dia", noite: "Noite" };
export const PROXIMO_TEMA: Record<ModoTema, ModoTema> = { auto: "dia", dia: "noite", noite: "auto" };

export function temaDoHorario(d = new Date()): "dia" | "noite" {
  const h = d.getHours();
  return h >= 6 && h < 18 ? "dia" : "noite";
}

export function lerModoTema(): ModoTema {
  try { const v = localStorage.getItem(CHAVE); if (v === "dia" || v === "noite" || v === "auto") return v; } catch { /* sem localStorage */ }
  return "auto";
}

export function aplicarTema(modo: ModoTema) {
  const efetivo = modo === "auto" ? temaDoHorario() : modo;
  document.documentElement.dataset.tema = efetivo === "noite" ? "escuro" : "claro";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", efetivo === "noite" ? "#07111f" : "#0C4817");
  return efetivo;
}

export function useTema() {
  const [modo, setModo] = useState<ModoTema>(lerModoTema);
  const [efetivo, setEfetivo] = useState<"dia" | "noite">(() => aplicarTema(lerModoTema()));
  useEffect(() => {
    try { localStorage.setItem(CHAVE, modo); } catch { /* ignora */ }
    setEfetivo(aplicarTema(modo));
    if (modo !== "auto") return;
    const t = setInterval(() => setEfetivo(aplicarTema("auto")), 60_000);
    return () => clearInterval(t);
  }, [modo]);
  // Tema trocado em outra aba: acompanha.
  useEffect(() => {
    const h = (e: StorageEvent) => { if (e.key === CHAVE && e.newValue && e.newValue in PROXIMO_TEMA) setModo(e.newValue as ModoTema); };
    addEventListener("storage", h);
    return () => removeEventListener("storage", h);
  }, []);
  return { modo, efetivo, alternar: () => setModo((m) => PROXIMO_TEMA[m]) };
}
