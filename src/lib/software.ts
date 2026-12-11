import type { CompanyInput } from "./types";

export interface SoftwareParameters {
  basis: "benchmark" | "actual";
  itSpendPctRevenue: number;
  cotsShareItBudget: number;
  customShareItBudget: number;
  annualCotsCost: number;
  annualCustomCost: number;
  replacementPct: number;
  runningCostPct: number;
  rebuildCostMultiple: number;
  migrationCostPct: number;
  rolloutMonths: number;
  contractDelayMonths: number;
}
export const DEFAULT_SOFTWARE: SoftwareParameters = {
  basis: "benchmark",
  itSpendPctRevenue: 0.057,
  cotsShareItBudget: 0.23,
  customShareItBudget: 0.15,
  annualCotsCost: 0,
  annualCustomCost: 0,
  replacementPct: 0.85,
  runningCostPct: 0.3,
  rebuildCostMultiple: 1,
  migrationCostPct: 0.15,
  rolloutMonths: 12,
  contractDelayMonths: 3,
};
export const SOFTWARE_SOURCES = [
  {
    title: "ISG 2025 IT Budgets and Spending Study",
    url: "https://isg-one.com/hubfs/isgmarketlens_itbudgets.pdf?hsLang=en",
    note: "Respondents reported 2024 IT spending averaging 5.7% of revenue. This includes services and staffing, not just software.",
  },
  {
    title: "Gartner worldwide IT forecast, July 2026",
    url: "https://www.gartner.com/en/newsroom/press-releases/2026-07-27-gartner-forecasts-worldwide-it-spending-to-grow-14-point-2-percent-in-2026-totaling-6-point-37-trillion",
    note: "Software represents about 23% of forecast global IT spend ($1,468B / $6,369B). Market context, not a measured enterprise budget allocation.",
  },
  {
    title: "Zylo 2026 SaaS Management Index commentary",
    url: "https://zylo.com/blog/track-saas-cost-savings-and-avoidance",
    note: "Zylo reports $9,455 median annual SaaS spend per employee in its dataset. SaaS only, in USD; this is a cross-check and is not converted or added to the model.",
  },
];
export function softwareCosts(input: CompanyInput, p: SoftwareParameters) {
  const it = input.revenueEur * p.itSpendPctRevenue;
  const cots =
    p.basis === "actual" ? p.annualCotsCost : it * p.cotsShareItBudget;
  const custom =
    p.basis === "actual" ? p.annualCustomCost : it * p.customShareItBudget;
  return { it, cots, custom, total: cots + custom };
}
export function computeSoftware(
  input: CompanyInput,
  p: SoftwareParameters = DEFAULT_SOFTWARE,
) {
  const costs = softwareCosts(input, p);
  const replacedCost = costs.total * p.replacementPct;
  const retainedCost = costs.total - replacedCost;
  const newRunningCost = replacedCost * p.runningCostPct;
  const annualSavings = replacedCost - newRunningCost;
  const rebuildCost = replacedCost * p.rebuildCostMultiple;
  const migrationCost = rebuildCost * p.migrationCostPct;
  const investment = rebuildCost + migrationCost;
  let cumulative = 0;
  let paybackMonth: number | null = null;
  const monthly = Array.from({ length: 120 }, (_, i) => {
    const month = i + 1;
    const built = Math.min(month / p.rolloutMonths, 1);
    const retired = Math.max(
      0,
      Math.min((month - p.contractDelayMonths) / p.rolloutMonths, 1),
    );
    const avoidedCost = (replacedCost * retired) / 12;
    const runningCost = (newRunningCost * built) / 12;
    const deliveryCost =
      month <= p.rolloutMonths ? investment / p.rolloutMonths : 0;
    const net = avoidedCost - runningCost - deliveryCost;
    cumulative += net;
    if (
      replacedCost > 0 &&
      annualSavings > 0 &&
      month >= p.rolloutMonths &&
      cumulative >= 0 &&
      paybackMonth === null
    )
      paybackMonth = month;
    return { month, avoidedCost, runningCost, deliveryCost, net, cumulative };
  });
  const years = [0, 1, 2].map((year) => {
    const rows = monthly.slice(year * 12, (year + 1) * 12);
    return {
      year: year + 1,
      avoidedCost: rows.reduce((a, r) => a + r.avoidedCost, 0),
      runningCost: rows.reduce((a, r) => a + r.runningCost, 0),
      deliveryCost: rows.reduce((a, r) => a + r.deliveryCost, 0),
      net: rows.reduce((a, r) => a + r.net, 0),
      cumulative: rows.at(-1)!.cumulative,
    };
  });
  return {
    ...costs,
    replacedCost,
    retainedCost,
    newRunningCost,
    annualSavings,
    rebuildCost,
    migrationCost,
    investment,
    paybackMonth,
    monthly: monthly.slice(0, 36),
    years,
    threeYearNet: monthly[35].cumulative,
  };
}
