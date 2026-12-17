import ExcelJS from "exceljs";
import {
  DEFAULT_PARAMETERS as p, FTE_DEFAULTS, FUNCTIONS, INDUSTRY_LIST, pctFteFor,
} from "@/data/model";
import { DEFAULT_SOFTWARE as sw, SOFTWARE_SOURCES } from "./software";
import type { AiEmployeeLinks } from "./types";

type Sheet = ExcelJS.Worksheet;
const navy = "002A6C", pale = "E8F0FA", ink = "122945", green = "116039";
const eur = '"€"#,##0;("€"#,##0);"-"';
const decimal = '#,##0.00;(#,##0.00);0.00';
const pct = '0.0%;(0.0%);0.0%';
const share = '0.000%;(0.000%);0.000%';
const multiple = '0.00"×"';
const last = 7 + FUNCTIONS.length, total = last + 1, profileEnd = 8 + INDUSTRY_LIST.length;
const processReady = 'Inputs!$C$35="Ready"';
const softwareReady = 'Software!$C$20="Ready"';
const moneyLimit = 1e14;

function font(color = ink, bold = false, size = 10) {
  return { name: "Aptos", size, bold, color: { argb: color } };
}
function fill(color: string): ExcelJS.Fill {
  return { type: "pattern", pattern: "solid", fgColor: { argb: color } };
}
function cell(ws: Sheet, address: string, value: ExcelJS.CellValue, format?: string) {
  const c = ws.getCell(address);
  c.value = value;
  c.font = font();
  c.alignment = { vertical: "middle", horizontal: format ? "right" : "left" };
  if (format) c.numFmt = format;
  return c;
}
function formula(ws: Sheet, address: string, expression: string, format = "0") {
  const c = cell(ws, address, { formula: expression }, format);
  c.font = font(ws.name === "Summary" ? ink : expression.includes("!") ? green : "000000");
  if (format === "@") c.alignment = { vertical: "middle", horizontal: "left" };
  return c;
}

// Withhold dependent schedules until their own drivers are available. An empty
// company template must not show a fabricated ranking, payback or cash balance.
function series(ws: Sheet, r: number, start: number, guard: string, expressions: string[], formats: string[]) {
  expressions.forEach((expr, i) => {
    const address = ws.getCell(r, start + i).address;
    formula(ws, address, `IF(${guard},${expr},"")`, formats[i] ?? eur);
  });
}
function edit(ws: Sheet, address: string, value: number | string | null, format: string,
              min = 0, max = 1, whole = false) {
  const c = cell(ws, address, value, format);
  c.fill = fill("FFF2C6");
  c.font = font("004CB3");
  if (format === "@") c.alignment = { vertical: "middle", horizontal: "left" };
  else c.dataValidation = {
    type: whole ? "whole" : "decimal", operator: "between", formulae: [min, max],
    allowBlank: true, showErrorMessage: true, errorStyle: "stop", errorTitle: "Check this input",
    error: `Enter ${whole ? "a whole number" : "a value"} between ${min} and ${max}.`,
  };
  return c;
}
function dropdown(ws: Sheet, address: string, value: string | null, source: string) {
  edit(ws, address, value, "@").dataValidation = {
    type: "list", formulae: [source], allowBlank: true, showErrorMessage: true,
    errorStyle: "stop", error: "Select a value from the list.",
  };
}
function note(ws: Sheet, address: string, text: string) {
  cell(ws, address, text).font = { ...font("465E7B"), italic: true };
}
function sheet(book: ExcelJS.Workbook, name: string, title: string, widths: number[],
               freeze = 0, columns = 2) {
  const ws = book.addWorksheet(name, {
    properties: { defaultRowHeight: 14, tabColor: { argb: name === "Summary" ? navy :
      ["Inputs", "Mapping", "Software"].includes(name) ? "1190CB" : "A4BFD9" } },
    views: [freeze ? { state: "frozen", ySplit: freeze, xSplit: columns, showGridLines: false }
      : { state: "normal", showGridLines: false }],
    pageSetup: {
      orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      paperSize: widths.length > 7 ? 8 as ExcelJS.PaperSize : 9,
      margins: { top: 0.25, bottom: 0.25, left: 0.25, right: 0.25, header: 0.1, footer: 0.1 },
      ...(freeze ? { printTitlesRow: `1:${freeze}` } : {}),
      ...(name === "Profiles" ? { printArea: "A1:A1" } : {}),
    },
  });
  ws.getColumn(1).width = 2.71;
  widths.forEach((width, i) => {
    ws.getColumn(i + 2).width = width;
    ws.getCell(2, i + 2).border = { bottom: { style: "thin", color: { argb: "1190CB" } } };
  });
  ws.getRow(2).height = 23;
  cell(ws, "B2", title).font = font(navy, true, 14);
  cell(ws, "B3", name).font = font("465E7B", true);
  return ws;
}
function headers(ws: Sheet, r: number, labels: string[], height = 30) {
  ws.getRow(r).height = height;
  labels.forEach((label, i) => {
    const c = ws.getCell(r, i + 2);
    c.value = label;
    c.font = font(navy, true);
    c.fill = fill(pale);
    c.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  });
}
function band(ws: Sheet, r: number, title: string, end = 5) {
  cell(ws, `A${r}`, "x").font = font("B9CADF");
  cell(ws, `B${r}`, title).font = font("FFFFFF", true);
  for (let i = 2; i <= end; i++) ws.getCell(r, i).fill = fill(navy);
  ws.getRow(r).height = 19;
}
function highlight(ws: Sheet, r: number, end: number) {
  for (let i = 2; i <= end; i++) {
    const c = ws.getCell(r, i);
    c.fill = fill(pale);
    c.font = { ...c.font, bold: true };
  }
}
function status(ws: Sheet, row: number, title: string, expression: string) {
  cell(ws, `B${row}`, title);
  formula(ws, `C${row}`, expression, "@");
  highlight(ws, row, 3);
  ws.addConditionalFormatting({
    ref: `C${row}`,
    rules: [{ type: "expression", priority: 1, formulae: [`C${row}<>"Ready"`],
      style: { fill: fill("FFF0E0"), font: font("893900", true) } }],
  });
}

// Each entry owns its row, default, display units, explanation and input limits.
type Driver = [number, string, number | null, string, string, number?, number?, boolean?];
function drivers(ws: Sheet, rows: Driver[]) {
  for (const [r, label, value, format, help, min, max, whole] of rows) {
    cell(ws, `B${r}`, label);
    edit(ws, `C${r}`, value, format, min, max, whole);
    note(ws, `E${r}`, help);
  }
}
function results(ws: Sheet, rows: [number, string, string, string?, string?][]) {
  for (const [r, label, expr, format, help] of rows) {
    cell(ws, `B${r}`, label);
    formula(ws, `C${r}`, expr, format ?? eur);
    if (help) note(ws, `E${r}`, help);
  }
}

function inputs(book: ExcelJS.Workbook) {
  const ws = sheet(book, "Inputs", "Company details and process assumptions", [42, 51, 2, 77]);
  band(ws, 5, "Company figures");
  cell(ws, "B6", "Company name");
  edit(ws, "C6", null, "@");
  note(ws, "E6", "Optional. Use one reporting year and enter all amounts in euros.");
  cell(ws, "B7", "Industry segment");
  book.definedNames.add(`Profiles!$B$8:$B$${profileEnd}`, "IndustrySegments");
  dropdown(ws, "C7", null, "IndustrySegments");
  note(ws, "E7", "Choose a segment or leave blank for the generic workforce profile.");
  drivers(ws, [
    [8, "Annual revenue", null, eur, "Enter a positive amount.", 0, moneyLimit],
    [9, "Annual profit", null, eur, "Use zero for break-even or a negative amount for a loss.", -moneyLimit, moneyLimit],
    [10, "Total FTE", null, decimal, "Enter full-time equivalents or supply revenue per FTE below.", 0, 1e7],
    [11, "Average revenue per FTE", null, eur, "Used to estimate headcount when total FTE is blank or zero.", 0, moneyLimit],
    [12, "Annual loaded cost per FTE", null, eur, "Include pay, benefits and employer costs.", 0, moneyLimit],
  ]);
  band(ws, 13, "Calculated company figures");
  results(ws, [
    [14, "Effective FTE", 'IF(C10>0,C10,IF(AND(C8>0,C11>0),C8/C11,""))', decimal],
    [15, "Revenue per FTE used", 'IF(C11>0,C11,IF(AND(C8>0,C10>0),C8/C10,""))'],
    [16, "Annual cost", 'IF(COUNT(C8:C9)=2,C8-C9,"")'],
    [17, "Industry", `IF(C18>0,INDEX(Profiles!$C$8:$C$${profileEnd},C18),"Check segment")`, "@"],
    [18, "Profile index", `IF(C7="",1,IFERROR(MATCH(C7,Profiles!$B$8:$B$${profileEnd},0),0))`, "0"],
  ]);
  band(ws, 19, "Process assumptions");
  drivers(ws, [
    [20, "Annual cost per AI employee", p.totalCostPerAiEmployeeEur, eur, "Operating cost per full-time equivalent covered by AI.", 0, 1e7],
    [21, "Implementation cost", p.implementationCostPctOfEmployeeCost, pct, "One-time cost as a share of annual AI operating costs.", 0, 10],
    [22, "Contribution margin", p.contributionMarginOnIncrementalRevenuePct, pct, "Share of additional revenue that contributes to profit."],
    [23, "Strategic importance weighting", p.strategicImportanceWeightingPct, pct, "Changes priority scores without changing annual value."],
    [24, "Planning window (months)", p.implementationWindowMonths, "0", "For comparison. The wave count and duration determine actual timing.", 1, 120, true],
    [25, "Months per wave", p.implementationDurationPerWaveMonths, "0", "Benefits start the month after each wave goes live.", 1, 60, true],
    [26, "Number of waves", p.numberOfWaves, "0", "Ranked functions are split into 1 to 12 sequential waves.", 1, 12, true],
    [27, "Reference FTE", p.scalingReferenceFte, decimal, "Above this size, capped functions grow more slowly.", 1, 1e7],
    [28, "FTE per growth step", p.scalingStepFte, decimal, "Growth applies proportionally to partial steps.", 1, 1e7],
    [29, "Growth per step", p.scalingGrowthPerStepPct, pct, "Growth in capped headcount per additional step."],
  ]);
  band(ws, 30, "Workforce scaling");
  results(ws, [
    [31, "Capped share of base workforce", `SUMIF(Mapping!D8:D${last},"capped",Mapping!E8:E${last})`, pct],
    [32, "Capped factor", 'IF(AND(C14<>"",C28>0),MIN(C14,C27)/C14*(1+C29*MAX(0,C14-C27)/C28),"")', multiple],
    [33, "Linear factor", 'IF(C32="","",IF(C31>=1,1,(1-C32*C31)/(1-C31)))', multiple],
  ]);
  status(ws, 35, "Process model", `IF(C18=0,"Select a listed segment",IF(OR(C8<=0,COUNT(C8:C9)<2),"Enter revenue and profit",IF(C14="","Enter FTE or revenue per FTE",IF(C12<=0,"Enter loaded cost per FTE",IF(OR(COUNT(C20:C29)<>10,MIN(C25:C28)<1,C26>12),"Check process assumptions",IF(COUNT(Mapping!K8:M${last})<>${FUNCTIONS.length * 3},"Check function assumptions","Ready"))))))`);
  results(ws, [
    [36, "Months beyond planning window", 'IF(C35="Ready",MAX(0,MAX(Waves!E8:E19)-C24),"")', "0"],
    [37, "Mapped FTE less effective FTE", `IF(C35="Ready",Mapping!J${total}-C14,"")`, decimal, "Review any difference after editing individual functions."],
  ]);
}

function mapping(book: ExcelJS.Workbook) {
  const ws = sheet(book, "Mapping", "Workforce allocation and AI coverage", [48, 10, 13, 14, 14, 16, 15, 15, 16, 15, 16, 16, 42], 7);
  note(ws, "B5", "An FTE override changes headcount only. Use the share override to change revenue allocation. Clear either override to restore its estimate.");
  note(ws, "B6", "Strategic importance ranges from −100% to 100%. Revenue leverage multiplies the share of revenue affected by AI.");
  headers(ws, 7, ["Function", "Code", "Scaling", "Base share", "Size factor", "Share override", "FTE share used", "FTE override", "FTE used", "AI capability", "Strategic importance", "Revenue leverage", "Function group"]);
  const profiles = sheet(book, "Profiles", "NDI workforce benchmarks by industry", [51, 48, ...FUNCTIONS.map(() => 14)], 7, 3);
  note(profiles, "B5", "Each column shows the workforce share for a function code on Mapping. The generic profile applies when no segment is selected.");
  headers(profiles, 7, ["Industry segment", "Industry", ...FUNCTIONS.map(f => f.l2Code)], 18);
  const segments = [{ l2Name: "Generic", l1Name: "All industries" }, ...INDUSTRY_LIST];
  segments.forEach((s, i) => {
    const r = i + 8;
    cell(profiles, `B${r}`, s.l2Name);
    cell(profiles, `C${r}`, s.l1Name);
    FUNCTIONS.forEach((f, j) => {
      const c = profiles.getCell(r, j + 4);
      cell(profiles, c.address, pctFteFor(f.l2Code, s.l2Name), share);
      if (i % 2 === 0) c.fill = fill("F3F7FC");
    });
  });
  FUNCTIONS.forEach((f, i) => {
    const r = i + 8, d = FTE_DEFAULTS[f.l2Code];
    const col = profiles.getColumn(i + 4).letter;
    cell(ws, `B${r}`, f.l2Name);
    cell(ws, `C${r}`, f.l2Code);
    cell(ws, `D${r}`, d?.scalingType ?? "linear");
    formula(ws, `E${r}`, `IF(Inputs!$C$18>0,INDEX(Profiles!${col}$8:${col}$${profileEnd},Inputs!$C$18),"")`, share);
    formula(ws, `F${r}`, `IF(D${r}="capped",Inputs!$C$32,Inputs!$C$33)`, multiple);
    edit(ws, `G${r}`, null, share);
    formula(ws, `H${r}`, `IF(G${r}<>"",G${r},IF(OR(E${r}="",F${r}=""),"",E${r}*F${r}))`, share);
    edit(ws, `I${r}`, null, decimal, 0, 1e7);
    formula(ws, `J${r}`, `IF(I${r}<>"",I${r},IF(OR(H${r}="",Inputs!$C$14=""),"",H${r}*Inputs!$C$14))`, decimal);
    edit(ws, `K${r}`, d?.aiCapability ?? 0.5, pct);
    edit(ws, `L${r}`, 0, pct, -1, 1);
    edit(ws, `M${r}`, d?.revenueLeverageFactor ?? 0, multiple, 0, 10);
    cell(ws, `N${r}`, f.l1Name);
  });
  cell(ws, `B${total}`, "Total allocation");
  for (const col of ["E", "H", "J"]) {
    formula(ws, `${col}${total}`, `IF(COUNT(${col}8:${col}${last})=${FUNCTIONS.length},SUM(${col}8:${col}${last}),"")`, col === "J" ? decimal : share);
  }
  highlight(ws, total, 10);
}

function processValues(book: ExcelJS.Workbook) {
  const ws = sheet(book, "Value", "Annual process value at full rollout", [48, 15, 15, 20, 20, 20, 16, 20, 20, 20, 20, 20, 13, 10, 12, 12], 7);
  note(ws, "B5", "Only the contribution margin on additional revenue enters annual value. Implementation is a one-time cost.");
  headers(ws, 7, ["Function", "Mapped FTE", "AI FTE", "Gross savings", "AI running cost", "Net savings", "Revenue impact", "Revenue uplift", "Incremental margin", "Annual value", "Implementation", "Priority score", "Rank", "Wave", "Start month", "Go-live month"]);
  const ranked = sheet(book, "Priorities", "Implementation priorities", [10, 48, 42, 12, 12, 12, 16, 16, 21, 21, 19], 7, 3);
  note(ranked, "B5", "The first ten functions are highlighted. Equal scores follow the original function order on Mapping.");
  headers(ranked, 7, ["Rank", "Function", "Function group", "Wave", "Start month", "Go-live month", "AI capability", "AI FTE", "Annual value", "Implementation", "Mapping row index"]);
  for (let r = 8; r <= last; r++) {
    formula(ws, `B${r}`, `Mapping!B${r}`, "@");
    series(ws, r, 3, processReady, [
      `Mapping!J${r}`, `C${r}*Mapping!K${r}`, `D${r}*Inputs!$C$12`, `D${r}*Inputs!$C$20`, `E${r}-F${r}`,
      `Mapping!H${r}*Mapping!K${r}*Mapping!M${r}`, `H${r}*Inputs!$C$8`, `I${r}*Inputs!$C$22`,
      `G${r}+J${r}`, `F${r}*Inputs!$C$21`, `K${r}*(1+Inputs!$C$23*Mapping!L${r})`,
      // Compare scores directly to avoid COUNTIF rounding long numeric criteria.
      `RANK(M${r},$M$8:$M$${last},0)+SUMPRODUCT(--($M$8:M${r}=M${r}))-1`,
      `ROUNDUP(N${r}*Inputs!$C$26/ROWS($B$8:$B$${last}),0)`,
      `(O${r}-1)*Inputs!$C$25+1`, `O${r}*Inputs!$C$25`,
    ], [decimal, decimal, eur, eur, eur, share, eur, eur, eur, eur, decimal, "0", "0", "0", "0"]);
    const lookup = (sheet: string, col: string) => `INDEX(${sheet}!${col}$8:${col}$${last},$L${r})`;
    series(ranked, r, 2, processReady, [
      `ROWS(B$8:B${r})`, lookup("Mapping", "B"), lookup("Mapping", "N"), lookup("Value", "O"),
      lookup("Value", "P"), lookup("Value", "Q"), lookup("Mapping", "K"), lookup("Value", "D"),
      lookup("Value", "K"), lookup("Value", "L"), `MATCH(B${r},Value!$N$8:$N$${last},0)`,
    ], ["0", "@", "@", "0", "0", "0", pct, decimal, eur, eur, "0"]);
    if (r <= 17) highlight(ranked, r, 11);
  }
  cell(ws, `B${total}`, "Full rollout");
  for (const col of "CDEFGHIJKL") {
    formula(ws, `${col}${total}`, `IF(${processReady},SUM(${col}8:${col}${last}),"")`, ws.getCell(`${col}8`).numFmt);
  }
  highlight(ws, total, 12);
}

function rollout(book: ExcelJS.Workbook) {
  const ws = sheet(book, "Waves", "Implementation schedule", [12, 13, 14, 14, 15, 20, 20, 20, 20, 20, 20, 20], 7);
  note(ws, "B5", "Each wave groups functions by rank. Annual amounts apply after go-live. Implementation costs are spread evenly across the wave.");
  headers(ws, 7, ["Wave", "Functions", "Start month", "Go-live month", "AI FTE", "Gross savings", "AI running cost", "Net savings", "Revenue uplift", "Incremental margin", "Annual value", "Implementation"]);
  for (let r = 8; r <= 19; r++) {
    series(ws, r, 2, `AND(${processReady},${r - 7}<=Inputs!$C$26)`, [
      String(r - 7), `COUNTIF(Value!$O$8:$O$${last},B${r})`, `(B${r}-1)*Inputs!$C$25+1`, `B${r}*Inputs!$C$25`,
      ...[..."DEFGIJKL"].map(col => `SUMIF(Value!$O$8:$O$${last},$B${r},Value!${col}$8:${col}$${last})`),
    ], ["0", "0", "0", "0", decimal]);
  }
  results(ws, [
    [21, "Duration", `IF(${processReady},MAX(E8:E19),"")`, '0" mo"'],
    [22, "Payback", `IF(${processReady},IF(Value!K${total}>0,Value!L${total}/(Value!K${total}/12),"n.a."),"")`, '0.0" mo"'],
  ]);
  note(ws, "D21", "Duration ends when the final wave goes live.");
  note(ws, "D22", "Approximate payback divides total implementation cost by monthly value at full rollout.");

  const cash = sheet(book, "ProcessCash", "Process cash flow over 36 months", [15, 21, 20, 20, 20, 20, 20, 20, 20, 15], 7);
  note(cash, "B5", "Costs appear as outflows. Monthly benefits begin after go-live. Net profit includes incremental margin and cost savings.");
  headers(cash, 7, ["Month", "Functions live", "Revenue uplift", "Incremental margin", "Gross savings", "AI running cost", "Implementation", "Net profit", "Cumulative profit", "Positive after low"]);
  for (let r = 8; r <= 43; r++) {
    cell(cash, `B${r}`, r - 7, "0");
    const live = (col: string) => `SUMIF(Waves!$E$8:$E$19,"<"&$B${r},Waves!${col}$8:${col}$19)`;
    series(cash, r, 3, processReady, [
      live("C"), `${live("J")}/12`, `${live("K")}/12`, `${live("G")}/12`, `-${live("H")}/12`,
      `-SUMIFS(Waves!$M$8:$M$19,Waves!$D$8:$D$19,"<="&B${r},Waves!$E$8:$E$19,">="&B${r})/Inputs!$C$25`,
      `SUM(E${r}:H${r})`, `SUM(I$8:I${r})`, `IF(AND(B${r}>$C$46,J${r}>0),1,0)`,
    ], ["0", eur, eur, eur, eur, eur, eur, eur, "0"]);
    if ((r - 7) % 12 === 0) highlight(cash, r, 10);
  }
  results(cash, [
    [45, "Low (€)", `IF(${processReady},MIN(0,J8:J43),"")`],
    [46, "Low month", `IF(${processReady},IF(C45<0,MATCH(C45,J8:J43,0),0),"")`, "0"],
    [47, "Break-even", `IF(${processReady},IFERROR(MATCH(1,K8:K43,0),"Not reached"),"")`, "0"],
    [48, "First live", `IF(${processReady},IF(C43>0,COUNTIF(C8:C43,0)+1,"Not reached"),"")`, "0"],
  ]);
  note(cash, "D45", "Lowest cumulative profit from the start through month 36.");
  note(cash, "D47", "First positive cumulative profit after the low point.");
  note(cash, "D48", "First month with live functions.");
}

function software(book: ExcelJS.Workbook) {
  const ws = sheet(book, "Software", "Software replacement assumptions and returns", [50, 43, 2, 78]);
  band(ws, 5, "Annual software costs");
  note(ws, "B6", "Choose benchmark to estimate costs from revenue, or actual to enter both annual costs below.");
  cell(ws, "B7", "Cost basis");
  dropdown(ws, "C7", sw.basis, '"benchmark,actual"');
  drivers(ws, [
    [8, "IT spend as a share of revenue", sw.itSpendPctRevenue, pct, "Benchmark estimate based on the ISG study below."],
    [9, "COTS and SaaS share of IT spend", sw.cotsShareItBudget, pct, "Planning assumption informed by Gartner’s global software share."],
    [10, "Custom software share of IT spend", sw.customShareItBudget, pct, "Planning assumption. Keep the two shares at or below 100% in total."],
    [11, "Actual annual COTS and SaaS cost", null, eur, "For actual costs, include software expenses that can stop.", 0, moneyLimit],
    [12, "Actual annual custom software cost", null, eur, "Enter zero if none. Exclude costs already counted as process savings.", 0, moneyLimit],
    [13, "Replacement share", sw.replacementPct, pct, "Share of annual software cost to retire."],
    [14, "New running cost", sw.runningCostPct, pct, "Share of replaced annual cost for operations and support.", 0, 3],
    [15, "Rebuild cost multiple", sw.rebuildCostMultiple, multiple, "Multiple of replaced annual cost.", 0, 10],
    [16, "Migration and integration", sw.migrationCostPct, pct, "Share of the rebuild investment.", 0, 3],
    [17, "Rollout duration (months)", sw.rolloutMonths, "0", "Running costs rise as the new software goes live.", 1, 60, true],
    [18, "Contract exit delay (months)", sw.contractDelayMonths, "0", "Months before savings on existing contracts begin.", 0, 60, true],
  ]);
  status(ws, 20, "Software model", 'IF(OR(COUNT(C13:C18)<>6,C17<1),"Check replacement assumptions",IF(C7="actual",IF(COUNT(C11:C12)=2,"Ready","Enter both annual costs"),IF(C7<>"benchmark","Choose a cost basis",IF(Inputs!C8<=0,"Enter revenue on Inputs",IF(OR(COUNT(C8:C10)<>3,C9+C10>1),"Check IT budget shares","Ready")))))');
  band(ws, 22, "Annual costs and investment");
  const ready = (expr: string) => `IF($C$20="Ready",${expr},"")`;
  results(ws, [
    [23, "Estimated annual IT budget", 'IF(AND(C7="benchmark",Inputs!C8>0,C8<>""),Inputs!C8*C8,"")'],
    [24, "Annual COTS and SaaS cost", ready('IF(C7="actual",C11,C23*C9)')],
    [25, "Annual custom software cost", ready('IF(C7="actual",C12,C23*C10)')],
    [26, "Current annual software cost", ready("SUM(C24:C25)")],
    [27, "Annual cost retired", ready("C26*C13")],
    [28, "Annual cost retained", ready("C26-C27")],
    [29, "New annual running cost", ready("C27*C14")],
    [30, "Future annual software cost", ready("SUM(C28:C29)")],
    [31, "Annual net savings", ready("C27-C29")],
    [32, "Annual cost reduction", ready('IFERROR(C31/C26,"n.a.")'), pct],
    [33, "Rebuild investment", ready("C27*C15")],
    [34, "Migration and integration investment", ready("C33*C16")],
    [35, "Total one-time investment", ready("SUM(C33:C34)")],
    [36, "36-month net benefit", "SoftwareCash!I43"],
    [37, "Payback month", ready('IFERROR(MATCH(1,SoftwareCash!J8:J127,0),"Not reached")'), "0", "First non-negative balance after rollout, tested through month 120."],
  ]);
  for (const r of [26, 31, 35, 36]) highlight(ws, r, 3);
  band(ws, 39, "Benchmark sources");
  SOFTWARE_SOURCES.forEach((s, i) => {
    const link = cell(ws, `B${40 + i}`, { text: s.title, hyperlink: s.url });
    link.font = { ...font(navy), underline: true };
    const detail = cell(ws, `E${40 + i}`, s.note);
    detail.alignment = { vertical: "middle", wrapText: true };
    ws.getRow(40 + i).height = 54;
  });
}

// All replacement percentages use the same rollout and contract-exit curves.
// Calculate the alternatives independently so a zero selection still has a sensitivity.
function softwareCash(book: ExcelJS.Workbook) {
  const cash = sheet(book, "SoftwareCash", "Software cash flow and payback", [12, 14, 14, 20, 20, 20, 20, 20, 13, 20, 13, 20, 13, 20, 13], 7);
  const review = sheet(book, "Sensitivity", "Software replacement sensitivity", [23, 21, 21, 21, 21, 20, 17]);
  const alternatives = [
    { rate: 0.8, cumulative: "K", flag: "L" },
    { rate: 0.85, cumulative: "M", flag: "N" },
    { rate: 0.9, cumulative: "O", flag: "P" },
  ];
  note(cash, "B5", "Months 1 to 36 feed the three-year comparison. Later months extend the payback test. The paid column shows 1 when the balance has recovered after rollout.");
  headers(cash, 7, ["Month", "Built", "Retired", "Avoided cost", "Running cost", "Delivery cost", "Net cash flow", "Cumulative", "Paid", ...alternatives.flatMap(({rate}) => [`${rate * 100}% cumulative`, `${rate * 100}% paid`])]);
  note(review, "B5", "Only the replacement share varies. All amounts are in euros and payback is measured from project start.");
  headers(review, 7, ["Replacement share", "Annual cost retired", "New running cost", "Annual savings", "Total investment", "36-month net benefit", "Payback month"]);
  ["C13", "C27", "C29", "C31", "C35", "C36", "C37"].forEach((source, i) =>
    formula(review, review.getCell(8, i + 2).address, `Software!${source}`, i === 0 ? '0.0%" chosen"' : i === 6 ? "0" : eur));
  highlight(review, 8, 8);
  alternatives.forEach(({rate, cumulative, flag}, i) => {
    const r = i + 9;
    cell(review, `B${r}`, rate, pct);
    series(review, r, 3, softwareReady, [
      `Software!$C$26*B${r}`, `C${r}*Software!$C$14`, `C${r}-D${r}`,
      `C${r}*Software!$C$15*(1+Software!$C$16)`, `SoftwareCash!${cumulative}43`,
      `IFERROR(MATCH(1,SoftwareCash!${flag}8:${flag}127,0),"Not reached")`,
    ], [eur, eur, eur, eur, eur, "0"]);
  });
  band(review, 13, "Chosen replacement share", 7);
  headers(review, 14, ["Period", "Avoided cost", "Running cost", "Delivery cost", "Net cash flow", "Cumulative"], 18);
  for (let year = 1; year <= 3; year++) {
    const end = year * 12 + 7;
    cell(review, `B${14 + year}`, `Year ${year}`);
    series(review, 14 + year, 3, softwareReady, [
      ...[..."EFGH"].map(c => `SUM(SoftwareCash!${c}${end - 11}:${c}${end})`), `SoftwareCash!I${end}`,
    ], []);
  }
  for (let r = 8; r <= 127; r++) {
    cell(cash, `B${r}`, r - 7, "0");
    const paid = (balance: string, replaced: string, savings: string) =>
      `IF(AND(${replaced}>0,${savings}>0,B${r}>=Software!$C$17,${balance}${r}>=0),1,0)`;
    const delivery = (amount: string) => `IF(B${r}<=Software!$C$17,${amount}/Software!$C$17,0)`;
    series(cash, r, 3, softwareReady, [
      `MIN(1,B${r}/Software!$C$17)`, `MAX(0,MIN(1,(B${r}-Software!$C$18)/Software!$C$17))`,
      `Software!$C$27*D${r}/12`, `Software!$C$29*C${r}/12`, delivery("Software!$C$35"),
      `E${r}-F${r}-G${r}`, r === 8 ? "H8" : `I${r-1}+H${r}`, paid("I", "Software!$C$27", "Software!$C$31"),
      ...alternatives.flatMap(({cumulative}, i) => {
        const base = (col: string) => `Sensitivity!$${col}$${i+9}`;
        const net = `${base("C")}*D${r}/12-${base("D")}*C${r}/12-${delivery(base("F"))}`;
        return [r === 8 ? net : `${cumulative}${r-1}+(${net})`, paid(cumulative, base("C"), base("E"))];
      }),
    ], [pct, pct, eur, eur, eur, eur, eur, "0", eur, "0", eur, "0", eur, "0"]);
    if (r <= 43 && (r - 7) % 12 === 0) highlight(cash, r, 16);
  }
}

function opportunities(book: ExcelJS.Workbook, links: AiEmployeeLinks) {
  const ws = sheet(book, "Opportunities", "Priority matrix and AI employee examples", [49, 11, 16, 16, 16, 11, 70], 7);
  note(ws, "B5", "The matrix plots FTE adjusted for strategic importance against AI capability. Bubble size reflects headcount.");
  note(ws, "B6", "Examples come from the NDI AI employee catalogue in order of fit. The matrix uses a minimum of 0.05 on its log scale and 0.5 for bubble size.");
  headers(ws, 7, ["Function", "Rank", "Adjusted FTE", "AI capability", "Bubble size", "Wave", "AI employee examples"]);
  FUNCTIONS.forEach((f, i) => {
    const r = i + 8;
    formula(ws, `B${r}`, `Mapping!B${r}`, "@");
    series(ws, r, 3, processReady, [
      `Value!N${r}`, `MAX(0.05,Mapping!J${r}*(1+Mapping!L${r}))`,
      `Mapping!K${r}`, `MAX(0.5,Mapping!J${r})`, `Value!O${r}`,
    ], ["0", decimal, pct, decimal, "0"]);
    const examples = (links.byFunction[f.l2Code] ?? []).map(e => `${e.code}  ${e.name}`);
    const c = cell(ws, `H${r}`, examples.join("\n") || "No matching template");
    c.alignment = { vertical: "middle", wrapText: true };
    const lines = examples.reduce((n, text) => n + Math.ceil(text.length / 58), 0);
    ws.getRow(r).height = 15 * Math.max(1, lines);
  });
  cell(ws, `B${total}`, "Matrix reference lines");
  formula(ws, `D${total}`, `IF(${processReady},MEDIAN(D8:D${last}),"")`, decimal);
  cell(ws, `E${total}`, 0.5, pct);
  highlight(ws, total, 5);
}

function summary(book: ExcelJS.Workbook) {
  const ws = sheet(book, "Summary", "NDI business case model", [41, 38, 2, 73]);
  note(ws, "B5", "Start on Inputs with revenue, profit, workforce and loaded cost. Review Mapping for individual functions and Software for replacement costs.");
  note(ws, "B6", "Amounts are in euros before tax, without discounting. Keep the two cases separate to avoid counting the same work twice.");
  band(ws, 8, "Process transformation");
  status(ws, 9, "Inputs", "Inputs!C35");
  results(ws, [
    [10, "Total annual value", `Value!K${total}`, eur, "Net savings plus the margin on additional revenue at full rollout."],
    [11, "Net annual cost savings", `Value!G${total}`],
    [12, "Annual revenue uplift", `Value!I${total}`],
    [13, "Additional annual margin", `Value!J${total}`],
    [14, "Target AI FTE", `Value!D${total}`, decimal],
    [15, "One-time implementation cost", `Value!L${total}`],
    [16, "Implementation time (months)", "Waves!C21", "0", "See Priorities for the ranked functions and Waves for timing."],
    [17, "Approximate payback (months)", "Waves!C22", "0.0", "Investment divided by monthly value at full rollout."],
    [18, "Cash break-even month", "ProcessCash!C47", "0", "First positive cumulative profit after the low point within 36 months."],
    [19, "36-month net profit", "ProcessCash!J43", eur, "Includes the cost and timing of each wave."],
  ]);
  band(ws, 21, "Software transformation");
  status(ws, 22, "Inputs", "Software!C20");
  results(ws, [
    [23, "Current annual software cost", "Software!C26"],
    [24, "Annual net savings", "Software!C31", eur, "See Sensitivity for the effects of changing the replacement share."],
    [25, "One-time investment", "Software!C35"],
    [26, "Payback month", "Software!C37", "0", "Measured from project start through month 120."],
    [27, "36-month net benefit", "Software!C36", eur, "Includes overlapping running costs and delayed contract exits."],
  ]);
  for (const r of [10, 19, 24, 27]) highlight(ws, r, 3);
  ws.pageSetup.fitToHeight = 1;
}

/** Generic, formula-driven counterpart of calc.ts and software.ts. No assessment,
 * account, research, uploaded logo or calculated client result is an input. */
export async function generateBusinessCaseModel(links: AiEmployeeLinks) {
  const book = new ExcelJS.Workbook();
  book.creator = "New Digital Intelligence";
  book.title = "NDI Business Case Model";
  book.calcProperties.fullCalcOnLoad = true;
  summary(book);
  inputs(book);
  mapping(book);
  processValues(book);
  rollout(book);
  software(book);
  softwareCash(book);
  opportunities(book, links);
  return book.xlsx.writeBuffer();
}
