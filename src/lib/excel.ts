import ExcelJS from "exceljs";
import sharp from "sharp";
import { computeAssessment } from "./calc";
import { evaluateModel } from "./models/definition";
import { computeSoftware, DEFAULT_SOFTWARE, SOFTWARE_SOURCES } from "./software";
import type { AssessmentData } from "./portal/types";
import type { AiEmployeeLinks } from "./types";

const NAVY = "002A6C", BLUE = "E8F0FA", INK = "122945", MUTED = "607695";
const EUR = '"€"#,##0;("€"#,##0);"—"';
const DECIMAL = '#,##0.0;(#,##0.0);"—"';
const INTEGER = '#,##0;(#,##0);"—"';
const PERCENT = '0.0%;(0.0%);"—"';
type Value = ExcelJS.CellValue;
type Column = { label: string; width: number; format?: string };
const money = (label: string): Column => ({ label, width: 22, format: EUR });
const number = (label: string, format = DECIMAL): Column => ({ label, width: 16, format });
const text = (label: string, width = 42): Column => ({ label, width });

export interface ExcelReportOptions {
  data: AssessmentData;
  logo: string | null;
  aiEmployees: AiEmployeeLinks;
  original: boolean;
  version: number;
  settingsVersion?: number;
  generatedAt?: Date;
}

/** A formatted report snapshot, using the same calculation engines as the web/PDF.
 * User strings are always literal cell values, never Excel formulas or external links.
 * Only report-owned totals and references are formulas, with cached values for viewers.
 */
export async function generateReportExcel(options: ExcelReportOptions): Promise<Buffer> {
  const { data, logo, aiEmployees } = options;
  const { input, parameters: p } = data;
  const result = computeAssessment(input, data.assumptions, p);
  const sp = data.software || DEFAULT_SOFTWARE;
  const software = computeSoftware(input, sp);
  const generated = options.generatedAt || new Date();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "New Digital Intelligence";
  workbook.title = `${input.companyName} — AI Opportunity Assessment`;
  workbook.subject = options.original ? "Original analyst assessment" : "Current assessment";
  workbook.created = generated;
  workbook.modified = generated;
  workbook.calcProperties.fullCalcOnLoad = true;

  function sheet(name: string, columns: Column[], note?: string, headerRow = 7) {
    const ws = workbook.addWorksheet(name, {
      properties: { defaultRowHeight: 21, tabColor: { argb: NAVY } },
      views: [{ state: "frozen", xSplit: 2, ySplit: headerRow, showGridLines: false }],
      pageSetup: {
        // OOXML paper size 8 is A3 (omitted from ExcelJS's enum).
        paperSize: (columns.length > 7 ? 8 : 9) as ExcelJS.PaperSize, orientation: "landscape",
        fitToPage: true, fitToWidth: 1, fitToHeight: 0,
        margins: { left: 0.25, right: 0.25, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
        printTitlesRow: `${headerRow}:${headerRow}`,
      },
      headerFooter: { oddFooter: "&LNDI | AI Opportunity Assessment&CConfidential&RPage &P of &N" },
    });
    ws.getColumn(1).width = 2;
    columns.forEach((c, i) => { ws.getColumn(i + 2).width = c.width; });
    const end = columns.length + 1;
    ws.mergeCells(2, 2, 2, end);
    ws.getCell(2, 2).value = input.companyName;
    ws.getCell(2, 2).font = { name: "Aptos", size: 14, bold: true, color: { argb: NAVY } };
    ws.getCell(2, 2).alignment = { vertical: "middle", wrapText: true };
    ws.getRow(2).height = 40;
    for (let c = 2; c <= end; c++) ws.getCell(2, c).border = { bottom: { style: "medium", color: { argb: NAVY } } };
    ws.mergeCells(3, 2, 3, end);
    ws.getCell(3, 2).value = name;
    ws.getCell(3, 2).font = { name: "Aptos", size: 10, bold: true, color: { argb: MUTED } };
    if (note) {
      ws.mergeCells(5, 2, 5, end);
      ws.getCell(5, 2).value = note;
      ws.getCell(5, 2).font = { name: "Aptos", size: 10, color: { argb: MUTED } };
      ws.getCell(5, 2).alignment = { wrapText: true, vertical: "middle" };
      ws.getRow(5).height = 44;
    }
    columns.forEach((c, i) => {
      const cell = ws.getCell(headerRow, i + 2);
      cell.value = c.label;
      cell.font = { name: "Aptos", size: 10, bold: true, color: { argb: "FFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
      cell.alignment = { wrapText: true, vertical: "middle", indent: 1 };
    });
    ws.getRow(headerRow).height = 46;
    function row(values: Value[], highlight = false) {
      const r = ws.rowCount + 1;
      let lines = 1;
      columns.forEach((column, i) => {
        const cell = ws.getCell(r, i + 2);
        const value = values[i] === "" ? null : values[i] ?? null;
        cell.value = value;
        cell.font = { name: "Aptos", size: 10, color: { argb: INK } };
        const numeric = typeof value === "number" || (value && typeof value === "object" && "formula" in value);
        cell.alignment = { wrapText: true, vertical: "middle", horizontal: numeric ? "right" : "left", indent: 1 };
        if (column.format) cell.numFmt = column.format;
        if (highlight || r % 2 === 0) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: highlight ? BLUE : "F5F8FC" } };
        cell.border = { bottom: { style: "hair", color: { argb: "DFE6EF" } } };
        const label = typeof value === "string" ? value : value && typeof value === "object" && "text" in value ? value.text : "";
        lines = Math.max(lines, ...label.split("\n").map(line => Math.ceil(line.length / (column.width * 0.85)) || 1));
        if (label.includes("\n")) lines = Math.max(lines, label.split("\n").reduce((n, line) => n + (Math.ceil(line.length / (column.width * 0.85)) || 1), 0));
        if (value && typeof value === "object" && "hyperlink" in value) cell.font = { ...cell.font, color: { argb: "205BA7" }, underline: true };
      });
      ws.getRow(r).height = Math.min(390, Math.max(26, lines * 14 + 10));
      return r;
    }
    function finish(filter = true) {
      if (filter && ws.rowCount > headerRow) ws.autoFilter = { from: { row: headerRow, column: 2 }, to: { row: ws.rowCount, column: end } };
      ws.pageSetup.printArea = `B2:${ws.getColumn(end).letter}${ws.rowCount}`;
    }
    return { ws, row, finish };
  }
  function totalRow(table: ReturnType<typeof sheet>, values: Value[]) {
    const r = table.row(values, true);
    table.ws.getRow(r).eachCell((cell, c) => {
      if (c < 2) return;
      cell.font = { ...cell.font, bold: true };
      cell.border = { top: { style: "thin", color: { argb: NAVY } } };
    });
    return r;
  }
  const sum = (col: string, last: number, value: number): Value => ({ formula: `SUM(${col}8:${col}${last})`, result: value });
  const ref = (tab: string, cell: string, value: number): Value => ({ formula: `'${tab}'!${cell}`, result: value });

  // Create the cover first; fill its references once the detail cells are known.
  const summary = sheet("Summary", [text("Business case / measure", 52), money("Value (EUR unless stated)"), text("Interpretation", 80)], undefined, 10);
  summary.ws.mergeCells("C5:D8");
  summary.ws.getCell("C5").value = `${options.original ? "Original analyst assessment at first sharing" : "Current assessment"}\nAssessment version ${options.version}${options.settingsVersion ? ` · Personal settings version ${options.settingsVersion}` : ""}\nExported ${generated.toISOString().replace("T", " ").slice(0, 19)} UTC\nReport snapshot: update inputs in the web assessment and download again.`;
  summary.ws.getCell("C5").font = { name: "Aptos", size: 10, color: { argb: MUTED } };
  summary.ws.getCell("C5").alignment = { wrapText: true, vertical: "middle" };
  [5, 6, 7, 8].forEach(r => { summary.ws.getRow(r).height = 20; });
  if (logo) {
    const bytes = Buffer.from(logo.substring(logo.indexOf(",") + 1), "base64");
    const image = await sharp(bytes, { limitInputPixels: 20_000_000 }).rotate().resize({ width: 240, height: 90, fit: "inside", withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true });
    const id = workbook.addImage({ base64: image.data.toString("base64"), extension: "png" });
    summary.ws.addImage(id, { tl: { col: 1, row: 4 }, ext: { width: image.info.width, height: image.info.height } });
  } else {
    summary.ws.getCell("B5").value = "NDI";
    summary.ws.getCell("B5").font = { name: "Aptos", size: 28, bold: true, color: { argb: "FF0000" } };
    summary.ws.getRow(5).height = 34;
  }

  const company = sheet("Company inputs", [text("Company input", 42), text("Value", 35), text("Source / meaning", 85)], "Company figures and provenance used in this report. Research notes identify uncertainties; scenario assumptions are on separate sheets.");
  const inputSource = input.source?.kind === "manual" ? "Entered by the user" : input.source?.kind === "saved" ? "Saved company research" : input.source?.kind === "research" ? "Company research" : "Source not recorded";
  company.row(["Company", input.companyName, inputSource]);
  const inputRows: [string, number, string, string][] = [
    ["Annual revenue", input.revenueEur, EUR, inputSource], ["Annual profit", input.profitEur, EUR, inputSource],
    ["Entered total FTE", input.totalFte, DECIMAL, "If zero, FTE is derived from revenue / average revenue per FTE."],
    ["Effective total FTE", result.totalFteCalculated, DECIMAL, "FTE used by the process model"],
    ["Average revenue per FTE", input.avgRevenuePerFte, EUR, inputSource],
    ["Annual loaded cost per FTE", input.avgLoadedCostPerFte, EUR, inputSource],
  ];
  inputRows.forEach(([label, value, format, note]) => { const r = company.row([label, value, note]); company.ws.getCell(r, 3).numFmt = format; });
  company.row(["Industry", input.industryL1, "Client scope"]);
  company.row(["Industry segment", input.industrySegment || "Not specified", "Client scope"]);
  company.row(["Research notes", input.source?.note || "No source notes recorded", input.source?.savedAt || ""]);
  if (input.source?.candidate) {
    company.row(["Research match", input.source.candidate.name, input.source.candidate.description]);
    company.row(["Location / domain", input.source.candidate.location, input.source.candidate.domain || "Not recorded"]);
  }
  company.finish(false);

  const assumptions = sheet("Process assumptions", [text("Assumption", 52), text("Value", 25), text("Meaning", 90)], "Scenario inputs used for agentic process transformation. Per-function assumptions appear in Function inputs. These are assumptions, not verified company facts.");
  const processParameters: [string, number, string, string][] = [
    ["Annual cost per AI employee", p.totalCostPerAiEmployeeEur, EUR, "Annual AI running cost per target AI FTE"],
    ["Implementation cost / annual AI employee cost", p.implementationCostPctOfEmployeeCost, PERCENT, "One-time implementation investment"],
    ["Contribution margin on incremental revenue", p.contributionMarginOnIncrementalRevenuePct, PERCENT, "Converts revenue uplift to incremental margin"],
    ["Strategic importance weighting", p.strategicImportanceWeightingPct, PERCENT, "Adjusts ranking score; does not increase financial value"],
    ["Implementation window (months)", p.implementationWindowMonths, INTEGER, "Planning window; actual timing follows the number and duration of waves below"],
    ["Implementation duration per wave (months)", p.implementationDurationPerWaveMonths, INTEGER, "Duration before each wave goes live"],
    ["Number of waves", p.numberOfWaves, INTEGER, "Implementation groups"],
    ["Scaling reference FTE", p.scalingReferenceFte, DECIMAL, "Reference company size for seeded headcount mapping"],
    ["Scaling step FTE", p.scalingStepFte, DECIMAL, "Company size increment for capped functions"],
    ["Scaling growth per step", p.scalingGrowthPerStepPct, PERCENT, "Capped function headcount growth per size step"],
  ];
  processParameters.forEach(([label, value, format, note]) => { const r = assumptions.row([label, value, note]); assumptions.ws.getCell(r, 3).numFmt = format; });
  assumptions.finish(false);

  const functions = [...result.functions].sort((a, b) => a.priorityRank - b.priorityRank);
  const priority = sheet("Priority functions", [number("Rank", INTEGER), text("Priority", 13), text("Function", 47), text("Function group", 32), number("Wave", INTEGER), number("AI capability", PERCENT), number("Target AI FTE"), money("Total value / year"), text("AI employee examples/templates to be reused", 75)], "One complete priority table. The first 10 functions are marked and highlighted. All matching templates are listed best fit first; demo links are on the AI employee templates sheet.");
  functions.forEach(f => priority.row([f.priorityRank, f.priorityRank <= 10 ? "TOP 10" : "", f.l2Name, f.l1Name, f.wave, f.aiCapabilityPct, f.targetAiFte, f.totalAnnualValueEur, (aiEmployees.byFunction[f.l2Code] || []).map(e => `${e.code}  ${e.name}`).join("\n") || "No matching template"], f.priorityRank <= 10));
  priority.finish();

  const fnInputs = sheet("Function inputs", [number("Rank", INTEGER), text("Function", 48), text("Code", 14), number("FTE"), number("Share of company FTE", PERCENT), number("AI capability", PERCENT), number("Strategic importance"), number("Revenue leverage factor")], "Current per-function assumptions, ordered by priority. Strategic importance ranges from −1 to +1. Revenue leverage is a scenario multiplier.");
  functions.forEach(f => fnInputs.row([f.priorityRank, f.l2Name, f.l2Code, f.fteCount, f.pctFte, f.aiCapabilityPct, f.strategicImportance, f.revenueLeverageFactor], f.priorityRank <= 10));
  fnInputs.finish();

  const detail = sheet("Process value", [number("Rank", INTEGER), text("Function", 45), number("Target AI FTE"), money("Gross cost savings / yr"), money("AI running cost / yr"), money("Net cost savings / yr"), money("Revenue uplift / yr"), money("Incremental margin / yr"), money("Total value / yr"), money("One-time implementation"), number("Priority score")], "Agentic process transformation. Total annual value = net cost savings + incremental margin on revenue uplift. Revenue uplift is not added again. Figures are annual at full rollout.");
  functions.forEach(f => detail.row([f.priorityRank, f.l2Name, f.targetAiFte, f.grossAnnualSavingEur, f.aiEmployeeCostEur, f.netAnnualValueEur, f.revenueUpliftEur, f.marginOnRevenueUpliftEur, f.totalAnnualValueEur, f.implementationCostEur, f.priorityScore]));
  detail.finish(); // Exclude the total from sorting/filtering.
  const lastFunction = detail.ws.rowCount;
  const totals = result.totals;
  const total = totalRow(detail, [null, "Total", sum("D", lastFunction, totals.targetAiFte), sum("E", lastFunction, totals.grossAnnualSavingEur), sum("F", lastFunction, totals.aiEmployeeCostEur), sum("G", lastFunction, totals.netAnnualValueEur), sum("H", lastFunction, totals.revenueUpliftEur), sum("I", lastFunction, totals.marginOnRevenueUpliftEur), sum("J", lastFunction, totals.totalAnnualValueEur), sum("K", lastFunction, totals.implementationCostEur)]);
  detail.finish(false);

  const waves = sheet("Implementation waves", [number("Wave", INTEGER), number("Functions", INTEGER), number("Start month", INTEGER), number("Go-live month", INTEGER), number("Target AI FTE"), money("Net cost savings / yr"), money("Revenue uplift / yr"), money("Incremental margin / yr"), money("Total value / yr"), money("One-time implementation")], "Benefits start in the month after each wave’s go-live month. Full-rollout annual values are shown; monthly timing appears on Process cash flow.");
  result.waves.forEach(w => waves.row([w.wave, w.functionCount, w.startMonth, w.goLiveMonth, w.targetAiFte, w.netAnnualValueEur, w.revenueUpliftEur, w.marginOnRevenueUpliftEur, w.totalAnnualValueEur, w.implementationCostEur]));
  waves.finish();

  const processCash = sheet("Process cash flow", [number("Month", INTEGER), number("Functions live", INTEGER), money("Revenue uplift"), money("Incremental margin"), money("Gross cost savings"), money("AI running cost"), money("Implementation cost"), money("Net P&L"), money("Cumulative net P&L")], "36-month process model. Costs are positive amounts; net P&L deducts running and implementation costs. Incremental margin, not gross revenue uplift, contributes to net P&L.");
  result.monthly.forEach(m => processCash.row([m.month, m.functionsLive, m.revenueUpliftEur, m.marginOnRevenueUpliftEur, m.grossCostSavingsEur, -m.aiRunningCostEur, -m.implementationCostEur, m.netPnLEur, m.cumulativeNetPnLEur]));
  processCash.finish();

  const softwareCase = sheet("Software case", [text("Assumption / measure", 53), text("Value", 27), text("Basis / interpretation", 95)], "AI-enabled software transformation. Replacement is measured by annual cost, subject to application-level feasibility. Process and software benefits are separate to avoid double counting.");
  const softwareCells: Record<string, number> = {};
  function sw(label: string, value: Value, note: string, format?: string, key?: string) {
    const r = softwareCase.row([label, value, note]);
    if (format) softwareCase.ws.getCell(r, 3).numFmt = format;
    if (key) softwareCells[key] = r;
    return r;
  }
  sw("Cost basis", sp.basis === "actual" ? "Client-entered software costs" : "Revenue-based benchmark estimate", "Include costs that can actually stop. Exclude costs already counted as process savings.");
  sw("IT spend / client revenue", sp.itSpendPctRevenue, "Scenario assumption; default informed by ISG. Used only in benchmark mode.", PERCENT);
  sw("COTS / SaaS share of IT budget", sp.cotsShareItBudget, "Scenario assumption; global software market context from Gartner. Benchmark mode only.", PERCENT);
  sw("Custom applications share of IT budget", sp.customShareItBudget, "Planning assumption, not a measured benchmark. Benchmark mode only.", PERCENT);
  sw("Entered annual COTS / SaaS cost", sp.annualCotsCost, "Used only in client-entered cost mode", EUR);
  sw("Entered annual custom software cost", sp.annualCustomCost, "Used only in client-entered cost mode", EUR);
  sw("Replacement percentage", sp.replacementPct, "Share of annual software cost to retire, not a count of applications", PERCENT);
  sw("New running cost / replaced annual cost", sp.runningCostPct, "AI-enabled replacement operations, hosting and support", PERCENT);
  sw("Rebuild cost multiple", sp.rebuildCostMultiple, "Multiple of replaced annual cost", '0.0"×"');
  sw("Migration / rebuild cost", sp.migrationCostPct, "Integration, migration and transition investment", PERCENT);
  sw("Rollout duration (months)", sp.rolloutMonths, "Linear implementation and running-cost ramp", INTEGER);
  sw("Contract exit delay (months)", sp.contractDelayMonths, "Delays retirement savings", INTEGER);
  totalRow(softwareCase, ["Calculated business case", null, "All financial amounts in EUR"]);
  sw("COTS / SaaS baseline per year", software.cots, sp.basis === "actual" ? "Client-entered cost" : "Revenue × IT spend % × COTS share", EUR);
  sw("Custom software baseline per year", software.custom, sp.basis === "actual" ? "Client-entered cost" : "Revenue × IT spend % × custom share", EUR);
  sw("Total current software cost per year", software.total, "COTS + custom software", EUR, "total");
  sw("Replaced annual software cost", software.replacedCost, "Current cost × replacement percentage", EUR);
  sw("Retained annual software cost", software.retainedCost, "Current cost − replaced cost", EUR);
  sw("New annual running cost", software.newRunningCost, "Replaced cost × running cost percentage", EUR);
  sw("Total future annual software cost", software.retainedCost + software.newRunningCost, "Retained cost + replacement running cost", EUR);
  sw("Annual net savings at full rollout", software.annualSavings, "Replaced cost − new running cost", EUR, "savings");
  sw("Rebuild investment", software.rebuildCost, "Replaced cost × rebuild multiple", EUR);
  sw("Migration investment", software.migrationCost, "Rebuild investment × migration percentage", EUR);
  sw("Total one-time investment", software.investment, "Rebuild + migration", EUR, "investment");
  sw("36-month net benefit", software.threeYearNet, "Cumulative net cash flow through month 36", EUR, "net36");
  sw("Payback month", software.paybackMonth ?? "Not reached within 120 months", "First non-negative cumulative cash flow after rollout completes", INTEGER, "payback");
  softwareCase.finish(false);

  const swCash = sheet("Software cash flow", [number("Month", INTEGER), money("Avoided software cost"), money("Replacement running cost"), money("Delivery investment"), money("Net cash flow"), money("Cumulative cash flow")], "36-month software model. Delivery investment is spread over rollout; legacy cost retirement starts after the contract exit delay. Costs are positive amounts and deducted from savings.");
  software.monthly.forEach(m => swCash.row([m.month, m.avoidedCost, m.runningCost, m.deliveryCost, m.net, m.cumulative]));
  swCash.finish();
  const sensitivity = sheet("Software sensitivity", [number("Replacement scenario", PERCENT), money("Annual net savings"), money("One-time investment"), money("36-month net benefit"), number("Payback month", INTEGER)], "80%, 85%, 90% and the selected replacement percentage, with all other client assumptions held constant. Payback is evaluated through month 120.");
  [...new Set([0.8, 0.85, 0.9, sp.replacementPct])].sort((a, b) => a - b).forEach(replacementPct => {
    const s = computeSoftware(input, { ...sp, replacementPct });
    sensitivity.row([replacementPct, s.annualSavings, s.investment, s.threeYearNet, s.paybackMonth ?? "Not reached"], replacementPct === sp.replacementPct);
  });
  sensitivity.finish();

  const templates = sheet("AI employee templates", [number("Function rank", INTEGER), text("Function", 46), text("Template code", 16), text("AI employee examples/templates to be reused", 58), text("Demo", 24)], `Reusable AI employee templates, in best-fit order. Catalogue version: ${aiEmployees.catalogVersion}.`);
  functions.forEach(f => (aiEmployees.byFunction[f.l2Code] || []).forEach(e => {
    let demo: Value = "Not published";
    if (e.videoUrl) {
      try { const url = new URL(e.videoUrl); if (url.protocol === "https:" || url.protocol === "http:") demo = { text: "View demo", hyperlink: url.href }; } catch { /* Invalid catalogue URL: omit link. */ }
    }
    templates.row([f.priorityRank, f.l2Name, e.code, e.name, demo]);
  }));
  templates.finish();

  const sources = sheet("Sources and methodology", [text("Topic / source", 44), text("Notes", 100), text("Reference", 42)], "Company research notes are preserved on Company inputs. Benchmarks support scenario assumptions; they do not establish this client’s actual costs.");
  sources.row(["Report snapshot", "This workbook records the exported assessment. Detail results are calculated by the web model; changing cells does not rerun or reprioritize the full model. Edit inputs in the client assessment and download a new workbook.", ""]);
  sources.row(["Process value", "Target AI FTE = function FTE × AI capability. Gross saving = target AI FTE × loaded cost. Net cost savings = gross saving − AI running cost. Total annual value = net cost savings + margin on incremental revenue.", ""]);
  sources.row(["Revenue uplift", "Function FTE share × AI capability × revenue leverage × company revenue. Incremental margin applies the contribution margin assumption. Revenue uplift is shown separately from profit contribution.", ""]);
  sources.row(["Priority and waves", "Priority score = total annual value × (1 + strategic weighting × strategic importance). Higher priority scores are scheduled first; implementation costs are spread across the implementation period.", ""]);
  sources.row(["Software replacement", "Replacement percentage refers to annual software cost. Validate application feasibility, contracts, security, migration and operating costs before using the scenario as a delivery commitment.", ""]);
  sources.row(["Separate business cases", "Do not add process and software benefits until overlapping labour, development and operating costs have been reconciled. This workbook does not produce an unadjusted combined total.", ""]);
  SOFTWARE_SOURCES.forEach(s => sources.row([s.title, s.note, { text: "Open source", hyperlink: s.url }]));
  sources.row(["Custom software allocation", "The default custom-applications allocation is an editable planning assumption, not a sourced enterprise benchmark.", ""]);
  sources.row(["AI employee catalogue", `Version ${aiEmployees.catalogVersion}; ${aiEmployees.source === "live" ? "live catalogue" : "bundled catalogue snapshot"}. Only public template information is included.`, ""]);
  sources.finish(false);

  totalRow(summary, ["01 · Agentic process transformation", null, "Annual values at full rollout"]);
  summary.row(["Total annual value", ref("Process value", `J${total}`, totals.totalAnnualValueEur), "Net cost savings + incremental margin; excludes double counting revenue uplift"]);
  summary.row(["Net annual cost savings", ref("Process value", `G${total}`, totals.netAnnualValueEur), "Gross cost savings less AI running cost"]);
  summary.row(["Annual revenue uplift", ref("Process value", `H${total}`, totals.revenueUpliftEur), "Revenue opportunity; only contribution margin enters annual value"]);
  const targetRow = summary.row(["Target AI FTE", ref("Process value", `D${total}`, totals.targetAiFte), "Capacity addressed by the scenario"]);
  summary.ws.getCell(targetRow, 3).numFmt = DECIMAL;
  summary.row(["One-time implementation", ref("Process value", `K${total}`, totals.implementationCostEur), "Implementation investment across all waves"]);
  const implementationMonths = summary.row([
    "Program implementation time (months)",
    { formula: `MAX('Implementation waves'!E8:E${waves.ws.rowCount})`, result: Math.max(0, ...result.waves.map(w => w.goLiveMonth)) },
    "Time from program start to the final wave’s go-live month",
  ]);
  summary.ws.getCell(implementationMonths, 3).numFmt = INTEGER;
  const endMonth = result.monthly.at(-1)!;
  summary.row(["36-month net P&L", ref("Process cash flow", `J${processCash.ws.rowCount}`, endMonth.cumulativeNetPnLEur), "Includes rollout timing and implementation costs"]);
  totalRow(summary, ["02 · AI-enabled software transformation", null, sp.basis === "actual" ? "Client-entered software cost scenario" : "Revenue-based benchmark cost scenario"]);
  summary.row(["Current annual software cost", ref("Software case", `C${softwareCells.total}`, software.total), "COTS / SaaS and custom applications"]);
  summary.row(["Annual net savings at full rollout", ref("Software case", `C${softwareCells.savings}`, software.annualSavings), "Replaced software cost less new running cost"]);
  summary.row(["One-time rebuild and migration", ref("Software case", `C${softwareCells.investment}`, software.investment), "Rebuild investment plus migration and integration"]);
  summary.row(["36-month net benefit", ref("Software case", `C${softwareCells.net36}`, software.threeYearNet), "Includes rollout, contract exit delay and delivery investment"]);
  const payback = summary.row(["Software payback (month)", software.paybackMonth === null ? "Not reached within 120 months" : ref("Software case", `C${softwareCells.payback}`, software.paybackMonth), "Measured from the start of implementation"]);
  summary.ws.getCell(payback, 3).numFmt = INTEGER;
  if (data.customModel) {
    const { definition, revision } = data.customModel;
    const custom = sheet("Custom model", [
      text("Type", 16), text("Label", 32), text("Key", 23), number("Value", "#,##0.######"), text("Unit", 15), text("Formula", 48),
    ], definition.name + " · v" + revision + " · Separate from process and software totals");
    custom.row(["Scope", definition.description]);
    for (const p of definition.parameters) custom.row(["Parameter", p.label, p.key, p.value, p.unit]);
    for (const o of evaluateModel(definition)) custom.row(["Result", o.label, o.key, o.value, o.unit, o.formula], true);
    custom.finish();
  }
  totalRow(summary, ["Workbook contents", null, "Use the sheet links below to review detail"]);
  workbook.worksheets.filter(ws => ws.name !== "Summary").forEach(ws => summary.row([{ text: ws.name, hyperlink: `#'${ws.name}'!B2` }, null, ws.getCell("B5").text]));
  summary.finish(false);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
