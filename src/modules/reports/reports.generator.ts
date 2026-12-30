import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { GenerateReportInput, ReportFormat, ReportType } from "./reports.types";

type Row = Record<string, unknown>;

interface ColumnSpec {
  header: string;
  key: string;
  width: number;
  money?: boolean;
  date?: boolean;
}

/** Column layouts per report type — a report is a table, not a JSON dump. */
const COLUMNS: Record<ReportType, ColumnSpec[]> = {
  [ReportType.DUES]: [
    { header: "Tenant", key: "fullName", width: 24 },
    { header: "Phone", key: "phone", width: 16 },
    { header: "Room", key: "roomNumber", width: 10 },
    { header: "Monthly Rent", key: "monthlyRent", width: 14, money: true },
    { header: "Due Amount", key: "dueAmount", width: 14, money: true },
    { header: "Joined On", key: "joinedOn", width: 14, date: true },
  ],
  [ReportType.COLLECTION]: [
    { header: "Receipt No", key: "receiptNo", width: 22 },
    { header: "Amount", key: "amount", width: 12, money: true },
    { header: "For Month", key: "dueMonth", width: 12 },
    { header: "Paid On", key: "paidOn", width: 14, date: true },
    { header: "Mode", key: "mode", width: 12 },
    { header: "UTR", key: "utr", width: 18 },
    { header: "Notes", key: "notes", width: 24 },
  ],
  [ReportType.EXPENSE]: [
    { header: "Category", key: "category", width: 14 },
    { header: "Amount", key: "amount", width: 12, money: true },
    { header: "Paid By", key: "paidBy", width: 16 },
    { header: "Paid To", key: "paidTo", width: 16 },
    { header: "Spent On", key: "spentOn", width: 14, date: true },
    { header: "Notes", key: "notes", width: 26 },
  ],
  [ReportType.TENANT]: [
    { header: "Name", key: "fullName", width: 24 },
    { header: "Phone", key: "phone", width: 16 },
    { header: "Room", key: "roomNumber", width: 10 },
    { header: "Monthly Rent", key: "monthlyRent", width: 14, money: true },
    { header: "Deposit", key: "securityDeposit", width: 12, money: true },
    { header: "Joined On", key: "joinedOn", width: 14, date: true },
    { header: "Status", key: "status", width: 12 },
  ],
  [ReportType.COMPLAINT]: [
    { header: "Title", key: "title", width: 26 },
    { header: "Room", key: "roomNumber", width: 10 },
    { header: "Priority", key: "priority", width: 12 },
    { header: "Status", key: "status", width: 12 },
    { header: "Serviced On", key: "servicedOn", width: 14, date: true },
    { header: "Actual Cost", key: "actualCost", width: 12, money: true },
  ],
  [ReportType.LEAD]: [
    { header: "Name", key: "name", width: 24 },
    { header: "Phone", key: "phone", width: 16 },
    { header: "Status", key: "status", width: 12 },
  ],
};

const formatCell = (value: unknown, spec: ColumnSpec): string => {
  if (value === undefined || value === null || value === "") return "-";
  if (spec.date) {
    const date = value instanceof Date ? value : new Date(String(value));
    return Number.isNaN(date.getTime()) ? String(value) : date.toISOString().slice(0, 10);
  }
  if (spec.money && typeof value === "number") {
    return `Rs ${value.toLocaleString("en-IN")}`;
  }
  return String(value);
};

class ReportGenerator {
  private async buildXlsx(payload: GenerateReportInput, rows: Row[]): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "RentOk";
    const sheet = workbook.addWorksheet(payload.reportType.toUpperCase());
    const columns = COLUMNS[payload.reportType] ?? [];

    sheet.columns = columns.map((column) => ({
      header: column.header,
      key: column.key,
      width: column.width,
    }));
    sheet.getRow(1).font = { bold: true };

    for (const row of rows) {
      sheet.addRow(
        Object.fromEntries(
          columns.map((column) => {
            const value = row[column.key];
            if (column.date && value) {
              const date = value instanceof Date ? value : new Date(String(value));
              return [column.key, Number.isNaN(date.getTime()) ? value : date];
            }
            return [column.key, value ?? ""];
          })
        )
      );
    }

    // Totals row for money columns
    const moneyColumns = columns.filter((column) => column.money);
    if (moneyColumns.length && rows.length) {
      const totals: Row = {};
      for (const column of moneyColumns) {
        totals[column.key] = rows.reduce(
          (sum, row) => sum + (typeof row[column.key] === "number" ? (row[column.key] as number) : 0),
          0
        );
      }
      const totalRow = sheet.addRow({ [columns[0].key]: "TOTAL", ...totals });
      totalRow.font = { bold: true };
    }

    const data = await workbook.xlsx.writeBuffer();
    return Buffer.from(data as ArrayBuffer);
  }

  private buildPdf(payload: GenerateReportInput, rows: Row[]): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: "A4", margin: 36 });
      const chunks: Buffer[] = [];
      doc.on("data", (chunk: Buffer) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      const columns = COLUMNS[payload.reportType] ?? [];
      const pageWidth = doc.page.width - 72;
      const totalWidth = columns.reduce((sum, column) => sum + column.width, 0);
      const colWidths = columns.map((column) => (column.width / totalWidth) * pageWidth);

      // Header
      doc.fontSize(16).font("Helvetica-Bold").text(`RentOk ${payload.reportType.toUpperCase()} Report`);
      doc
        .fontSize(9)
        .font("Helvetica")
        .fillColor("#555555")
        .text(
          `Period: ${payload.from.toISOString().slice(0, 10)} to ${payload.to
            .toISOString()
            .slice(0, 10)}   |   Generated: ${new Date()
            .toISOString()
            .slice(0, 10)}   |   Records: ${rows.length}`
        );
      doc.moveDown(0.8);

      const drawHeaderRow = () => {
        let x = 36;
        const y = doc.y;
        doc.font("Helvetica-Bold").fontSize(8).fillColor("#000000");
        columns.forEach((column, index) => {
          doc.text(column.header, x, y, { width: colWidths[index] - 4 });
          x += colWidths[index];
        });
        doc
          .moveTo(36, doc.y + 2)
          .lineTo(36 + pageWidth, doc.y + 2)
          .strokeColor("#888888")
          .stroke();
        doc.moveDown(0.4);
      };

      drawHeaderRow();
      doc.font("Helvetica").fontSize(8).fillColor("#000000");

      for (const row of rows) {
        if (doc.y > doc.page.height - 60) {
          doc.addPage();
          drawHeaderRow();
          doc.font("Helvetica").fontSize(8).fillColor("#000000");
        }
        let x = 36;
        const y = doc.y;
        let maxHeight = 0;
        columns.forEach((column, index) => {
          const text = formatCell(row[column.key], column);
          const height = doc.heightOfString(text, { width: colWidths[index] - 4 });
          maxHeight = Math.max(maxHeight, height);
          doc.text(text, x, y, { width: colWidths[index] - 4 });
          x += colWidths[index];
        });
        doc.y = y + maxHeight + 4;
      }

      // Totals
      const moneyColumns = columns.filter((column) => column.money);
      if (moneyColumns.length && rows.length) {
        doc.moveDown(0.5);
        doc.font("Helvetica-Bold").fontSize(9);
        for (const column of moneyColumns) {
          const total = rows.reduce(
            (sum, row) =>
              sum + (typeof row[column.key] === "number" ? (row[column.key] as number) : 0),
            0
          );
          doc.text(`Total ${column.header}: Rs ${total.toLocaleString("en-IN")}`, 36);
        }
      }

      doc.end();
    });
  }

  async build(payload: GenerateReportInput, rows: unknown[]): Promise<Buffer> {
    const typedRows = rows as Row[];
    if (payload.format === ReportFormat.PDF) {
      return this.buildPdf(payload, typedRows);
    }
    return this.buildXlsx(payload, typedRows);
  }
}

export const reportGenerator = new ReportGenerator();
