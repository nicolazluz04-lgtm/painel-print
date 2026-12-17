import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatarDuracao, NIVEIS, type NivelAlerta } from "../domain/alertas";
import { tamanhoArquivo } from "../lib/formato";

export function Modal({ titulo, aoFechar, children, largura = 640, rodape, nome }: { titulo: ReactNode; aoFechar: () => void; children: ReactNode; largura?: number; rodape?: ReactNode; nome?: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && aoFechar();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [aoFechar]);
  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div className="modal" style={{ maxWidth: largura }} role="dialog" aria-modal="true" aria-label={nome ?? (typeof titulo === "string" ? titulo : undefined)}>
        <header className="modal-topo"><h2>{titulo}</h2><button className="btn-icone" onClick={aoFechar} aria-label="Fechar">✕</button></header>
        <div className="modal-corpo">{children}</div>
        {rodape && <footer className="modal-rodape">{rodape}</footer>}
      </div>
    </div>
  );
}

export function Campo({ rotulo, children, dica, largo }: { rotulo: string; children: ReactNode; dica?: string; largo?: boolean }) {
  return (
    <label className={`campo${largo ? " largo" : ""}`}>
      <span className="campo-rotulo">{rotulo}</span>
      {children}
      {dica && <small className="campo-dica">{dica}</small>}
    </label>
  );
}

export function PillAlerta({ nivel, minutos, espera }: { nivel: NivelAlerta; minutos?: number; espera?: boolean }) {
  const nome = espera ? "Espera justificada" : NIVEIS.find((n) => n.id === nivel)?.nome;
  return (
    <span className={`pill-alerta nivel-${espera ? "espera" : nivel}`} title={nome}>
      <span className="pill-ponto" aria-hidden />
      {nome}{minutos != null && nivel !== "liberado" && !espera && nivel !== "normal" ? ` · ${formatarDuracao(minutos)}` : ""}
    </span>
  );
}

export function Vazio({ children }: { children: ReactNode }) { return <div className="vazio">{children}</div>; }

export function SeloDemo({ texto = "Dados fictícios" }: { texto?: string }) {
  return <span className="selo-demo" title="Dado de exemplo para demonstração — não é real">{texto}</span>;
}

export function Bolinha({ cor, tamanho = 10 }: { cor: string; tamanho?: number }) {
  return <span className="bolinha" style={{ background: cor, width: tamanho, height: tamanho }} aria-hidden />;
}

/** Seleção de fotos, vídeos e documentos (com lista e remoção antes de enviar). */
export function SeletorArquivos({ arquivos, aoMudar, limiteMB = 50, rotulo = "📎 Adicionar fotos, vídeos ou documentos" }: { arquivos: File[]; aoMudar: (f: File[]) => void; limiteMB?: number; rotulo?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [erro, setErro] = useState("");
  return (
    <div className="seletor-arquivos">
      <input ref={ref} type="file" multiple hidden accept="image/*,video/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt"
        onChange={(e) => {
          const novos = Array.from(e.target.files ?? []);
          const grandes = novos.filter((f) => f.size > limiteMB * 1048576);
          setErro(grandes.length ? `Acima de ${limiteMB} MB (ignorado): ${grandes.map((f) => f.name).join(", ")}` : "");
          aoMudar([...arquivos, ...novos.filter((f) => f.size <= limiteMB * 1048576)]);
          e.target.value = "";
        }} />
      <button type="button" className="btn btn-sec" onClick={() => ref.current?.click()}>{rotulo}</button>
      {erro && <small className="erro-texto">{erro}</small>}
      {arquivos.length > 0 && (
        <ul className="lista-arquivos">
          {arquivos.map((f, i) => (
            <li key={i}><span>{f.type.startsWith("image") ? "🖼" : f.type.startsWith("video") ? "🎬" : "📄"} {f.name}</span><small>{tamanhoArquivo(f.size)}</small>
              <button type="button" className="btn-icone" aria-label={`Remover ${f.name}`} onClick={() => aoMudar(arquivos.filter((_, j) => j !== i))}>✕</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Confirmar({ texto, aoConfirmar, aoFechar }: { texto: string; aoConfirmar: () => void; aoFechar: () => void }) {
  return (
    <Modal titulo="Confirmar" aoFechar={aoFechar} largura={420}
      rodape={<><button className="btn btn-sec" onClick={aoFechar}>Cancelar</button><button className="btn btn-perigo" onClick={() => { aoConfirmar(); aoFechar(); }}>Confirmar</button></>}>
      <p>{texto}</p>
    </Modal>
  );
}
