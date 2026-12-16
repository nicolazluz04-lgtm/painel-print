// Logomarca da Print (mesmo arquivo usado no painel atual), servida junto do site.
export function LogoPrint({ className = "", altura }: { className?: string; altura?: number }) {
  return <img className={`logo-print ${className}`} src="./logo-print.png" alt="Print — Entregando soluções" style={altura ? { height: altura } : undefined} draggable={false} />;
}
