export async function createExcelReport(report) {
  const XLSX = await import("xlsx");
  const workbook = XLSX.utils.book_new();
  workbook.Props = { Author: "She Store", Title: report.title, CreatedDate: new Date(report.snapshotAt) };
  workbook.Workbook = { Views: [{ RTL: true }] };
  const meta = XLSX.utils.aoa_to_sheet([["شي ستور", report.title], ["أساس التاريخ", report.dateBasis], ["وقت اللقطة (UTC)", report.snapshotAt],
    ["من", report.from || ""], ["إلى", report.to || ""], ["سجلات بلا تاريخ مستبعدة", report.undatedRecords]]);
  meta["!cols"] = [{ wch: 32 }, { wch: 48 }];
  XLSX.utils.book_append_sheet(workbook, meta, "بيانات التقرير");
  for (const sheet of report.sheets) {
    const worksheet = XLSX.utils.aoa_to_sheet([sheet.columns, ...sheet.rows]);
    worksheet["!cols"] = sheet.columns.map((name) => ({ wch: Math.min(42, Math.max(18, name.length + 4)) }));
    worksheet["!autofilter"] = { ref: worksheet["!ref"] };
    for (const [key, cell] of Object.entries(worksheet)) if (!key.startsWith("!") && cell.t === "n") cell.z = '#,##0.00;[Red]-#,##0.00';
    XLSX.utils.book_append_sheet(workbook, worksheet, sheet.name);
  }
  return XLSX.write(workbook, { type: "array", bookType: "xlsx" });
}

export async function createPdfReport(report, fontBytes) {
  const { jsPDF } = await import("jspdf");
  const { autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const bytes = new Uint8Array(fontBytes);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  doc.addFileToVFS("Amiri-Regular.ttf", btoa(binary));
  doc.addFont("Amiri-Regular.ttf", "Amiri", "normal");
  doc.setFont("Amiri", "normal");
  doc.setLanguage("ar");
  doc.setProperties({ title: report.title, author: "She Store" });
  const arabicTextOptions = { align: "right", isInputVisual: false, isInputRtl: false, isSymmetricSwapping: false };
  report.sheets.forEach((sheet, index) => {
    if (index) doc.addPage();
    doc.setR2L(true);
    doc.setFontSize(18);
    doc.text(`شي ستور · ${report.title}`, 283, 16, arabicTextOptions);
    doc.setFontSize(10);
    doc.text(`${report.dateBasis} · ${sheet.name}`, 283, 25, arabicTextOptions);
    doc.setR2L(false);
    doc.text(`${report.from || ""} / ${report.to || ""}   |   ${report.snapshotAt}`, 14, 32);
    autoTable(doc, {
      startY: 38, margin: { top: 16, right: 14, left: 14, bottom: 16 },
      head: [[...sheet.columns].reverse()], body: sheet.rows.map((row) => [...row].reverse().map((value) => typeof value === "number" ? value.toFixed(2) : String(value ?? ""))),
      styles: { font: "Amiri", fontStyle: "normal", fontSize: 9, halign: "right", cellPadding: 2, overflow: "linebreak" },
      headStyles: { font: "Amiri", fontStyle: "normal", fillColor: [71, 20, 63] },
      alternateRowStyles: { fillColor: [248, 245, 249] },
      willDrawCell: ({ cell }) => { doc.setR2L(/[\u0600-\u06ff]/.test(String(cell.raw))); },
      didDrawPage: () => {
        doc.setR2L(false); doc.setFontSize(9);
        doc.text(`${doc.getCurrentPageInfo().pageNumber}`, 14, 203);
      }
    });
  });
  return doc.output("arraybuffer");
}

export async function downloadFinanceReport(report, format) {
  let buffer;
  if (format === "xlsx") buffer = await createExcelReport(report);
  else if (format === "pdf") {
    const { default: fontUrl } = await import("../assets/Amiri-Regular.ttf?url");
    const response = await fetch(fontUrl);
    if (!response.ok) throw new Error("تعذر تحميل الخط العربي للتقرير.");
    buffer = await createPdfReport(report, await response.arrayBuffer());
  } else throw new Error("صيغة تقرير غير معروفة");
  const url = URL.createObjectURL(new Blob([buffer], { type: format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `she-store-${report.type}-${report.snapshotAt.slice(0, 10)}.${format}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
