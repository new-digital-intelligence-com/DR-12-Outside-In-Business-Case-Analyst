import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeSoftware,
  DEFAULT_SOFTWARE,
  softwareCosts,
} from "../src/lib/software";
import type { CompanyInput } from "../src/lib/types";
const input: CompanyInput = {
  companyName: "Example",
  revenueEur: 100000000,
  profitEur: 10000000,
  totalFte: 500,
  avgRevenuePerFte: 200000,
  avgLoadedCostPerFte: 60000,
  industryL1: "Manufacturing",
  industrySegment: "",
  researched: true,
};
const approx = (a: number, b: number) =>
  assert.ok(Math.abs(a - b) < 0.001, `${a} != ${b}`);
test("benchmark scales with client revenue; actual spend overrides it", () => {
  approx(softwareCosts(input, DEFAULT_SOFTWARE).total, 2166000);
  approx(
    softwareCosts({ ...input, revenueEur: 200000000 }, DEFAULT_SOFTWARE).total,
    4332000,
  );
  approx(
    softwareCosts(input, {
      ...DEFAULT_SOFTWARE,
      basis: "actual",
      annualCotsCost: 80000,
      annualCustomCost: 20000,
    }).total,
    100000,
  );
});
test("85% replacement includes rebuild, migration, dual running and contract exit timing", () => {
  const r = computeSoftware(input, {
    ...DEFAULT_SOFTWARE,
    basis: "actual",
    annualCotsCost: 100000,
    annualCustomCost: 0,
  });
  approx(r.annualSavings, 59500);
  approx(r.retainedCost + r.newRunningCost, 40500);
  approx(r.investment, 97750);
  approx(r.years[0].net, -85000);
  approx(r.threeYearNet, 32229.1666666667);
  assert.equal(r.paybackMonth, 30);
  assert.ok(r.monthly[0].net < 0);
});
test("zero replacement and uneconomic running costs do not report positive payback", () => {
  const zero = computeSoftware(input, {
    ...DEFAULT_SOFTWARE,
    replacementPct: 0,
  });
  assert.equal(zero.annualSavings, 0);
  assert.equal(zero.investment, 0);
  assert.equal(zero.paybackMonth, null);
  const loss = computeSoftware(input, {
    ...DEFAULT_SOFTWARE,
    runningCostPct: 1.2,
  });
  assert.ok(loss.annualSavings < 0);
  assert.equal(loss.paybackMonth, null);
});
test("longer contract exit delay reduces three-year benefit; 80/85/90 sensitivity stays consistent", () => {
  const immediate = computeSoftware(input, {
    ...DEFAULT_SOFTWARE,
    contractDelayMonths: 0,
  });
  const late = computeSoftware(input, {
    ...DEFAULT_SOFTWARE,
    contractDelayMonths: 24,
  });
  assert.ok(late.threeYearNet < immediate.threeYearNet);
  const results = [0.8, 0.85, 0.9].map((replacementPct) =>
    computeSoftware(input, { ...DEFAULT_SOFTWARE, replacementPct }),
  );
  assert.ok(
    results[0].annualSavings < results[1].annualSavings &&
      results[1].annualSavings < results[2].annualSavings,
  );
  for (const r of results)
    approx(
      r.monthly.reduce((n, m) => n + m.net, 0),
      r.threeYearNet,
    );
});
