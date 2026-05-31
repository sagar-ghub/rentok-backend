import { GenerateReportInput, ReportFormat } from "./reports.types";

class ReportGenerator {
  private escapePdfText(value: string): string {
    return value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  }

  private buildPdfBuffer(payload: GenerateReportInput, rows: unknown[]): Buffer {
    const lines = [
      `RentOk ${payload.reportType.toUpperCase()} Report`,
      `Period: ${payload.from.toISOString().slice(0, 10)} to ${payload.to.toISOString().slice(0, 10)}`,
      `Generated: ${new Date().toISOString().slice(0, 10)}`,
      `Total records: ${rows.length}`,
      "",
      ...rows.slice(0, 18).map((row, index) => `${index + 1}. ${JSON.stringify(row).slice(0, 110)}`),
    ];
    const content = [
      "BT",
      "/F1 18 Tf",
      "50 790 Td",
      ...lines.flatMap((line, index) => [
        index === 1 ? "/F1 10 Tf" : "",
        `(${this.escapePdfText(line)}) Tj`,
        "0 -24 Td",
      ]),
      "ET",
    ].filter(Boolean).join("\n");
    const objects = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
      `<< /Length ${Buffer.byteLength(content, "utf8")} >>\nstream\n${content}\nendstream`,
    ];
    let pdf = "%PDF-1.4\n";
    const offsets = [0];
    objects.forEach((object, index) => {
      offsets.push(Buffer.byteLength(pdf, "utf8"));
      pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    });
    const xrefOffset = Buffer.byteLength(pdf, "utf8");
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    offsets.slice(1).forEach((offset) => {
      pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
    });
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
    return Buffer.from(pdf, "utf8");
  }

  build(payload: GenerateReportInput, rows: unknown[]): Buffer {
    if (payload.format === ReportFormat.PDF) {
      return this.buildPdfBuffer(payload, rows);
    }

    const serialized = JSON.stringify(
      {
        reportType: payload.reportType,
        from: payload.from.toISOString(),
        to: payload.to.toISOString(),
        generatedAt: new Date().toISOString(),
        rows,
      },
      null,
      2
    );
    return Buffer.from(serialized);
  }
}

export const reportGenerator = new ReportGenerator();
