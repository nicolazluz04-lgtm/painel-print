// Exportação de relatórios: Excel (.xlsx, exceljs) e PDF (jspdf + autotable).
// As bibliotecas são carregadas só quando a pessoa clica em exportar.
export interface Tabela { titulo: string; colunas: string[]; linhas: (string | number)[][]; }

function baixar(blob: Blob, nome: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export async function exportarExcel(nome: string, tabelas: Tabela[], cabecalho: string[]) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Gestão SOS";
  wb.created = new Date();
  for (const t of tabelas) {
    const ws = wb.addWorksheet(t.titulo.slice(0, 31).replace(/[\\/?*[\]:]/g, "-"));
    cabecalho.forEach((l) => ws.addRow([l]).font = { italic: true, color: { argb: "FF64748B" } });
    ws.addRow([]);
    const h = ws.addRow(t.colunas);
    h.font = { bold: true, color: { argb: "FFFFFFFF" } };
    h.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A5F" } }; });
    t.linhas.forEach((l) => ws.addRow(l));
    ws.columns.forEach((col, i) => { col.width = Math.min(48, Math.max(10, t.colunas[i]?.length ?? 10, ...t.linhas.map((l) => String(l[i] ?? "").length)) + 2); });
  }
  const buf = await wb.xlsx.writeBuffer();
  baixar(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${nome}.xlsx`);
}

export async function exportarPdf(nome: string, titulo: string, tabelas: Tabela[], cabecalho: string[]) {
  const { jsPDF } = await import("jspdf");
  const { autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  doc.setFontSize(16); doc.text(titulo, 14, 15);
  doc.setFontSize(9); doc.setTextColor(100);
  cabecalho.forEach((l, i) => doc.text(l, 14, 21 + i * 4.5));
  let y = 23 + cabecalho.length * 4.5;
  for (const t of tabelas) {
    if (y > 180) { doc.addPage(); y = 15; }
    doc.setFontSize(11); doc.setTextColor(20); doc.text(t.titulo, 14, y);
    autoTable(doc, { startY: y + 2, head: [t.colunas], body: t.linhas.map((l) => l.map(String)), styles: { fontSize: 8 }, headStyles: { fillColor: [30, 58, 95] }, margin: { left: 14, right: 14 } });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  }
  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(150); doc.text(`Gestão SOS · página ${i}/${paginas}`, 14, 203); }
  baixar(doc.output("blob"), `${nome}.pdf`);
}
