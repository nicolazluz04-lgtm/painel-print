import { useState } from "react";
import type { Anexo } from "../domain/tipos";
import { useSOS } from "../data/store";
import { dataHora, tamanhoArquivo } from "../lib/formato";

/** Lista de anexos; o arquivo é baixado sob demanda (link assinado de 10 min no Supabase). */
export function ListaAnexos({ anexos }: { anexos: Anexo[] }) {
  const { arm, avisar } = useSOS();
  const [prev, setPrev] = useState<{ url: string; a: Anexo } | null>(null);
  if (!anexos.length) return null;
  async function abrir(a: Anexo) {
    try {
      const url = await arm.urlArquivo(a.caminho);
      if (!url) return avisar("erro", "Arquivo não encontrado neste navegador.");
      if (a.mime.startsWith("image/") || a.mime.startsWith("video/")) setPrev({ url, a });
      else window.open(url, "_blank", "noopener");
    } catch (e) { avisar("erro", (e as Error).message); }
  }
  return (
    <>
      <ul className="lista-anexos">
        {anexos.map((a) => (
          <li key={a.id}><button className="btn-link" onClick={() => abrir(a)}>{a.mime.startsWith("image") ? "🖼" : a.mime.startsWith("video") ? "🎬" : "📄"} {a.nome}</button>
            <small>{tamanhoArquivo(a.tamanho)} · {a.enviado_por} · {dataHora(a.criado_em)}</small></li>
        ))}
      </ul>
      {prev && (
        <div className="modal-fundo" onClick={() => setPrev(null)}>
          <div className="previa" onClick={(e) => e.stopPropagation()}>
            <header><strong>{prev.a.nome}</strong><button className="btn-icone" onClick={() => setPrev(null)} aria-label="Fechar">✕</button></header>
            {prev.a.mime.startsWith("video") ? <video src={prev.url} controls /> : <img src={prev.url} alt={prev.a.nome} />}
          </div>
        </div>
      )}
    </>
  );
}
