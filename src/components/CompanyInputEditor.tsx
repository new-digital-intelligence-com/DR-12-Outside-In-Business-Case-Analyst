import type { CompanyInput } from "@/lib/types";
import { L1_INDUSTRIES, segmentsForIndustry } from "@/data/model";
export default function CompanyInputEditor({
  input,
  onChange,
}: {
  input: CompanyInput;
  onChange: (input: CompanyInput) => void;
}) {
  function update(patch: Partial<CompanyInput>) {
    onChange({ ...input, ...patch });
  }
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="text-lg font-semibold">Company inputs</h2>
      <p className="mt-1 text-sm text-slate-500">
        Review the company figures. FTE mapping is preserved when you change
        these inputs; adjust the mapping to match any workforce changes.
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="portal-label">
          Company name
          <input
            className="portal-input"
            value={input.companyName}
            onChange={(e) => update({ companyName: e.target.value })}
          />
        </label>
        {(
          [
            ["Revenue (EUR/year)", "revenueEur"],
            ["Profit (EUR/year)", "profitEur"],
            ["Total FTE (0 to estimate)", "totalFte"],
            ["Average revenue per FTE (EUR)", "avgRevenuePerFte"],
            ["Average loaded cost per FTE (EUR)", "avgLoadedCostPerFte"],
          ] as const
        ).map(([label, key]) => (
          <label key={key} className="portal-label">
            {label}
            <input
              type="number"
              step="any"
              min={key === "profitEur" ? undefined : 0}
              className="portal-input"
              value={input[key]}
              onChange={(e) => update({ [key]: Number(e.target.value) })}
            />
          </label>
        ))}
        <label className="portal-label">
          Industry
          <select
            className="portal-input"
            value={input.industryL1}
            onChange={(e) =>
              update({
                industryL1: e.target.value,
                industrySegment:
                  segmentsForIndustry(e.target.value)[0]?.l2Name || "",
              })
            }
          >
            <option value="">Select industry</option>
            {L1_INDUSTRIES.map((i) => (
              <option key={i.code}>{i.name}</option>
            ))}
          </select>
        </label>
        <label className="portal-label">
          Industry segment
          <select
            className="portal-input"
            value={input.industrySegment}
            onChange={(e) => update({ industrySegment: e.target.value })}
          >
            <option value="">Select segment</option>
            {segmentsForIndustry(input.industryL1).map((s) => (
              <option key={s.l2Code}>{s.l2Name}</option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}
