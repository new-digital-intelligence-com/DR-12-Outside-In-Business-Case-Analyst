import { test } from "node:test";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import sharp from "sharp";
import { generateReportExcel } from "../src/lib/excel";
import { computeAssessment, seedFunctionAssumptions } from "../src/lib/calc";
import { computeSoftware, DEFAULT_SOFTWARE } from "../src/lib/software";
import { DEFAULT_PARAMETERS } from "../src/data/model";
import { attachmentDisposition, reportFilename } from "../src/lib/reportFile";
import type { AssessmentData } from "../src/lib/portal/types";
import type { AiEmployeeLinks } from "../src/lib/types";

const input = { companyName: "Export verification fixture", revenueEur: 1e8, profitEur: 1e7, totalFte: 500, avgRevenuePerFte: 200000, industryL1: "Manufacturing", industrySegment: "", avgLoadedCostPerFte: 60000, researched: false, source: { kind: "manual" as const, note: "Client figures entered manually." } };
const data: AssessmentData = { input, parameters: { ...DEFAULT_PARAMETERS, numberOfWaves: 6, implementationDurationPerWaveMonths: 3 }, assumptions: seedFunctionAssumptions(input), software: { ...DEFAULT_SOFTWARE, replacementPct: 0.87 } };
const links: AiEmployeeLinks = { catalogVersion: "unit", source: "snapshot", byFunction: Object.fromEntries(data.assumptions.map(a => [a.l2Code, [{ code: "FO-01", name: "Template fixture", category: "Front office", tagline: "", videoUrl: "https://example.com/demo" }]])) };
const options = { data, logo: null, aiEmployees: links, original: false, version: 3, generatedAt: new Date("2026-12-12T12:00:00Z") };
async function load(bytes: Buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes as unknown as Parameters<typeof wb.xlsx.load>[0]);
  return wb;
}
function valueFor(ws: ExcelJS.Worksheet, label: string): ExcelJS.CellValue {
  let value: ExcelJS.CellValue = null;
  ws.eachRow(row => { if (row.getCell(2).value === label) value = row.getCell(3).value; });
  return value;
}

test("custom model export recalculates numeric results and keeps expressions literal", async () => {
  const customModel = { id: randomUUID(), revision: 1, definition: {
    name: "Capacity", description: "Hours saved",
    parameters: [{ key: "hours", label: "Hours", unit: "h", value: 30 }],
    outputs: [{ key: "saved", label: "Saved", unit: "h", formula: "hours / 2" }],
  } };
  const wb = await load(await generateReportExcel({ ...options, data: { ...data, customModel } }));
  const ws = wb.getWorksheet("Custom model")!;
  assert.equal(ws.getCell("E10").value, 15);
  assert.equal(ws.getCell("G10").value, "hours / 2");
});

test("Excel contains all functions, styled top ten, numeric finances, templates and reconciled report totals", async () => {
  const wb = await load(await generateReportExcel(options));
  const result = computeAssessment(data.input, data.assumptions, data.parameters);
  const software = computeSoftware(data.input, data.software);
  assert.equal(wb.worksheets.length, 13);
  const priority = wb.getWorksheet("Priority functions")!;
  assert.equal(priority.rowCount, 72);
  assert.equal(priority.getCell("J7").value, "AI employee examples/templates to be reused");
  for (let rank = 1; rank <= 65; rank++) {
    const r = rank + 7;
    const f = result.functions.find(f => f.priorityRank === rank)!;
    assert.equal(priority.getCell(r, 2).value, rank);
    assert.equal(priority.getCell(r, 3).value, rank <= 10 ? "TOP 10" : null);
    assert.equal(priority.getCell(r, 4).value, f.l2Name);
    assert.equal(priority.getCell(r, 9).value, f.totalAnnualValueEur);
    assert.match(priority.getCell(r, 9).numFmt, /€/);
    assert.match(priority.getCell(r, 10).text, /Template fixture/);
  }
  assert.deepEqual(priority.getCell("B8").fill, { type: "pattern", pattern: "solid", fgColor: { argb: "E8F0FA" } });
  assert.equal(priority.views[0].showGridLines, false);
  assert.ok(priority.autoFilter);
  assert.equal(priority.pageSetup.fitToWidth, 1);
  const summary = wb.getWorksheet("Summary")!;
  assert.equal((valueFor(summary, "Total annual value") as ExcelJS.CellFormulaValue).result, result.totals.totalAnnualValueEur);
  assert.deepEqual(valueFor(summary, "Program implementation time (months)"), { formula: "MAX('Implementation waves'!E8:E13)", result: 18 });
  assert.equal((valueFor(summary, "Annual net savings at full rollout") as ExcelJS.CellFormulaValue).result, software.annualSavings);
  const detail = wb.getWorksheet("Process value")!;
  assert.equal(detail.getCell("J73").formula, "SUM(J8:J72)");
  assert.equal(detail.getCell("J73").result, result.totals.totalAnnualValueEur);
  const cash = wb.getWorksheet("Process cash flow")!;
  for (const m of result.monthly) {
    assert.equal(cash.getCell(m.month + 7, 8).value, -m.implementationCostEur);
    assert.equal(cash.getCell(m.month + 7, 10).value, m.cumulativeNetPnLEur);
  }
  assert.equal(wb.getWorksheet("Software cash flow")!.getCell("G43").value, software.threeYearNet);
  assert.equal(wb.getWorksheet("Software sensitivity")!.rowCount, 11);
  assert.equal(wb.getWorksheet("AI employee templates")!.getCell("F8").hyperlink, "https://example.com/demo");
  wb.eachSheet(ws => ws.eachRow(row => row.eachCell(cell => {
    assert.notEqual(cell.type, ExcelJS.ValueType.Error);
    if (cell.type === ExcelJS.ValueType.Formula) assert.equal(typeof cell.result, "number");
  })));
});

test("Excel preserves client logos including WebP and keeps user text literal", async () => {
  const bytes = await sharp({ create: { width: 200, height: 80, channels: 3, background: "#002a6c" } }).webp().toBuffer();
  const unsafeText = '=HYPERLINK("https://untrusted.test","Click")';
  const wb = await load(await generateReportExcel({ ...options, logo: `data:image/webp;base64,${bytes.toString("base64")}`, original: true, data: { ...data, input: { ...input, companyName: unsafeText } } }));
  const summary = wb.getWorksheet("Summary")!;
  assert.equal(summary.getCell("B2").type, ExcelJS.ValueType.String);
  assert.equal(summary.getCell("B2").value, unsafeText);
  assert.match(summary.getCell("C5").text, /Original analyst assessment/);
  assert.equal(summary.getImages().length, 1);
  assert.equal(wb.getImage(Number(summary.getImages()[0].imageId)).extension, "png");
});

test("Excel uses actual software costs and handles zero replacement without formula errors", async () => {
  const software = { ...DEFAULT_SOFTWARE, basis: "actual" as const, annualCotsCost: 123000, annualCustomCost: 45000, replacementPct: 0 };
  const wb = await load(await generateReportExcel({ ...options, data: { ...data, software } }));
  const sw = wb.getWorksheet("Software case")!;
  assert.equal(valueFor(sw, "Total current software cost per year"), 168000);
  assert.equal(valueFor(sw, "Annual net savings at full rollout"), 0);
  assert.equal(valueFor(sw, "Payback month"), "Not reached within 120 months");
  assert.equal(reportFilename('Škoda / Client', "xlsx"), "Škoda Client - AI Opportunity Assessment.xlsx");
  assert.match(attachmentDisposition(reportFilename("Škoda", "xlsx")), /filename\*=UTF-8''%C5%A0koda/);
});
