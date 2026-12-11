import type { CompanyInput, ResearchResponse } from "./types";

export const NUMERIC_PROFILE_FIELDS = [
  "revenueEur",
  "profitEur",
  "totalFte",
  "avgRevenuePerFte",
  "avgLoadedCostPerFte",
] as const;
export type NumericProfileField = (typeof NUMERIC_PROFILE_FIELDS)[number];
export type CompanyProfileField =
  | NumericProfileField
  | "industryL1"
  | "industrySegment";
export type CompanyProfileDraft = Omit<CompanyInput, NumericProfileField> &
  Record<NumericProfileField, number | "">;

/** An empty input is a missing fact; an explicit zero (such as break-even profit) is a value. */
export function profileDraft(input: CompanyInput): CompanyProfileDraft {
  const draft: CompanyProfileDraft = { ...input };
  if (!input.source) {
    for (const field of NUMERIC_PROFILE_FIELDS) {
      if (input[field] === 0) draft[field] = "";
    }
  }
  return draft;
}

/** A partial or failed research result must not erase known company figures. */
export function mergeResearchFigures(
  draft: CompanyProfileDraft,
  result: ResearchResponse,
): CompanyProfileDraft {
  const next = { ...draft };
  for (const field of NUMERIC_PROFILE_FIELDS) {
    const value = result[field];
    if (typeof value === "number" && Number.isFinite(value))
      next[field] = value;
  }
  if (result.industryL1) {
    if (result.industryL1 !== draft.industryL1) next.industrySegment = "";
    next.industryL1 = result.industryL1;
  }
  if (result.industrySegment) next.industrySegment = result.industrySegment;
  return next;
}

export function profileInput(draft: CompanyProfileDraft): CompanyInput {
  return {
    ...draft,
    revenueEur: Number(draft.revenueEur),
    profitEur: Number(draft.profitEur),
    totalFte: Number(draft.totalFte),
    avgRevenuePerFte:
      draft.avgRevenuePerFte === "" && Number(draft.totalFte) > 0
        ? Number(draft.revenueEur) / Number(draft.totalFte)
        : Number(draft.avgRevenuePerFte),
    avgLoadedCostPerFte: Number(draft.avgLoadedCostPerFte),
  };
}

export function missingProfileRequirements(
  draft: CompanyProfileDraft,
): string[] {
  const missing: string[] = [];
  if (!(Number(draft.revenueEur) > 0)) missing.push("revenue");
  if (draft.profitEur === "") missing.push("profit (enter 0 for break-even)");
  if (!(Number(draft.totalFte) > 0 || Number(draft.avgRevenuePerFte) > 0))
    missing.push("total FTE or average revenue per FTE");
  if (!(Number(draft.avgLoadedCostPerFte) > 0))
    missing.push("average loaded cost per FTE");
  if (!draft.industryL1) missing.push("industry");
  if (!draft.industrySegment) missing.push("industry segment");
  return missing;
}
