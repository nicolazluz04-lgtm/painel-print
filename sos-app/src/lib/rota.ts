// Navegação por endereço (#/tela/parâmetro): funciona em hospedagem estática e mantém o botão Voltar.
import { useEffect, useState } from "react";

export function lerRota(): string[] {
  return location.hash.replace(/^#\/?/, "").split("?")[0].split("/").filter(Boolean).map(decodeURIComponent);
}
export function irPara(caminho: string) { location.hash = `#/${caminho}`; }
export function useRota() {
  const [r, setR] = useState(lerRota);
  useEffect(() => {
    const h = () => { setR(lerRota()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", h);
    return () => window.removeEventListener("hashchange", h);
  }, []);
  return r;
}
