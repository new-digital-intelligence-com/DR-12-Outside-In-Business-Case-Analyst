import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mergeResearchFigures,
  missingProfileRequirements,
  profileDraft,
  profileInput,
} from "../src/lib/companyProfile";
import { buildSnapshot } from "../src/lib/assistant/snapshot";
import type { CompanyInput, ResearchResponse } from "../src/lib/types";

const empty: CompanyInput = {
  companyName: "Client company",
  revenueEur: 0,
  profitEur: 0,
  totalFte: 0,
  avgRevenuePerFte: 0,
  avgLoadedCostPerFte: 0,
  industryL1: "",
  industrySegment: "",
  researched: false,
};
const partial: ResearchResponse = {
  live: true,
  companyName: "Client company",
  revenueEur: 10000000,
  profitEur: null,
  totalFte: 100,
  avgRevenuePerFte: null,
  avgLoadedCostPerFte: null,
  industryL1: "Manufacturing",
  industrySegment: "Industrial Equipment & Machinery",
  note: "",
};

test("missing research figures stay blank, including profit, while genuine zero is retained", () => {
  const draft = mergeResearchFigures(profileDraft(empty), partial);
  assert.equal(draft.revenueEur, 10000000);
  assert.equal(draft.profitEur, "");
  assert.equal(draft.avgLoadedCostPerFte, "");
  assert.deepEqual(missingProfileRequirements(draft), [
    "profit (enter 0 for break-even)",
    "average loaded cost per FTE",
  ]);
  assert.equal(
    mergeResearchFigures(draft, { ...partial, profitEur: 0 }).profitEur,
    0,
  );
});

test("manual fields survive partial or unsuccessful research and can complete the profile", () => {
  const draft = {
    ...mergeResearchFigures(profileDraft(empty), partial),
    profitEur: 0,
    avgLoadedCostPerFte: 60000,
  };
  const refreshed = mergeResearchFigures(draft, {
    ...partial,
    revenueEur: null,
    totalFte: null,
    industryL1: null,
    industrySegment: null,
  });
  assert.deepEqual(refreshed, draft);
  assert.deepEqual(missingProfileRequirements(refreshed), []);
  assert.equal(profileInput(refreshed).avgRevenuePerFte, 100000);
  assert.equal(profileInput(refreshed).profitEur, 0);
});

test("headcount or revenue per FTE is required, and an industry change clears an incompatible segment", () => {
  const draft = {
    ...mergeResearchFigures(profileDraft(empty), partial),
    totalFte: "" as const,
    profitEur: -100000,
    avgLoadedCostPerFte: 60000,
  };
  assert.ok(
    missingProfileRequirements(draft).includes(
      "total FTE or average revenue per FTE",
    ),
  );
  assert.deepEqual(
    missingProfileRequirements({ ...draft, avgRevenuePerFte: 200000 }),
    [],
  );
  const changed = mergeResearchFigures(draft, {
    ...partial,
    industryL1: "Financial Services",
    industrySegment: null,
  });
  assert.equal(changed.industrySegment, "");
});

test("the assistant receives missing figures as unknown rather than zero", () => {
  const company = profileInput(
    mergeResearchFigures(profileDraft(empty), partial),
  );
  const snapshot = JSON.parse(
    buildSnapshot(
      {
        view: "research",
        company,
        research: {
          phase: "form",
          missingFields: [
            "profitEur",
            "avgLoadedCostPerFte",
            "avgRevenuePerFte",
          ],
        },
      },
      null,
    ),
  );
  assert.equal(snapshot.company.profitEur, null);
  assert.equal(snapshot.company.costCalculatedEur, null);
  assert.equal(snapshot.company.avgLoadedCostPerFteEur, null);
  assert.equal(snapshot.company.revenueEur, 10000000);
  assert.equal(snapshot.company.totalFteUsedForMapping, 100);
});
