import type { CompanyInput } from "@/lib/types";
import {
  computeSoftware,
  DEFAULT_SOFTWARE,
  SOFTWARE_SOURCES,
  softwareCosts,
  type SoftwareParameters,
} from "@/lib/software";
import { formatEur, formatPct } from "@/lib/format";

export default function SoftwareBusinessCase({
  input,
  parameters = DEFAULT_SOFTWARE,
  onChange,
}: {
  input: CompanyInput;
  parameters?: SoftwareParameters;
  onChange?: (p: SoftwareParameters) => void;
}) {
  const p = parameters;
  const result = computeSoftware(input, p);
  const eur = (v: number) => formatEur(v, { compact: true });
  const set = (key: keyof SoftwareParameters, value: number) =>
    onChange?.({ ...p, [key]: value });
  function number(
    label: string,
    key: keyof SoftwareParameters,
    percent = false,
    max = 1e14,
    step = 1,
  ) {
    return (
      <label className="portal-label" key={key}>
        {label}
        <input
          type="number"
          min={key === "rolloutMonths" ? 1 : 0}
          max={max}
          step={step}
          value={Number((Number(p[key]) * (percent ? 100 : 1)).toFixed(4))}
          onChange={(e) =>
            set(
              key,
              Math.max(
                key === "rolloutMonths" ? 1 : 0,
                Math.min(max, Number(e.target.value)),
              ) / (percent ? 100 : 1),
            )
          }
          className="portal-input"
        />
      </label>
    );
  }
  return (
    <section className="software-business-case print-breakable space-y-5 rounded-xl border border-blue-100 bg-white p-5 sm:p-7">
      <div>
        <p className="text-xs font-semibold tracking-widest text-blue-700">
          BUSINESS CASE / 02
        </p>
        <h2 className="mt-1 text-xl font-semibold">
          AI-enabled software transformation
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Rebuild eligible commercial software (COTS / SaaS) and custom
          applications with AI-enabled delivery, sized for {input.companyName}.
        </p>
      </div>
      {onChange && (
        <div className="print-hide space-y-5 rounded-xl bg-slate-50 p-4">
          <label className="portal-label">
            Cost baseline
            <select
              className="portal-input"
              value={p.basis}
              onChange={(e) => {
                const costs = softwareCosts(input, p);
                onChange({
                  ...p,
                  basis: e.target.value as SoftwareParameters["basis"],
                  ...(e.target.value === "actual"
                    ? {
                        annualCotsCost: Math.round(costs.cots),
                        annualCustomCost: Math.round(costs.custom),
                      }
                    : {}),
                });
              }}
            >
              <option value="benchmark">
                Estimate from client revenue and IT budget
              </option>
              <option value="actual">Enter client software costs</option>
            </select>
          </label>
          <div className="grid gap-4 sm:grid-cols-3">
            {p.basis === "benchmark" ? (
              <>
                {number(
                  "IT budget (% of revenue)",
                  "itSpendPctRevenue",
                  true,
                  100,
                  0.1,
                )}
                {number(
                  "COTS / SaaS (% of IT budget)",
                  "cotsShareItBudget",
                  true,
                  100,
                  1,
                )}
                {number(
                  "Custom applications (% of IT budget)",
                  "customShareItBudget",
                  true,
                  100,
                  1,
                )}
              </>
            ) : (
              <>
                {number("Annual COTS / SaaS cost (EUR)", "annualCotsCost")}
                {number(
                  "Annual custom software cost (EUR)",
                  "annualCustomCost",
                )}
              </>
            )}
          </div>
          <p className="text-xs leading-5 text-slate-500">
            Include licences, support, application operations and recurring
            custom development that can actually stop. Exclude new business
            features and costs already counted as process savings.
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            {number(
              "Software cost to replace (%)",
              "replacementPct",
              true,
              100,
              1,
            )}
            {number(
              "New annual running cost (% of replaced cost)",
              "runningCostPct",
              true,
              300,
              1,
            )}
            {number(
              "Rebuild cost (× replaced annual cost)",
              "rebuildCostMultiple",
              false,
              10,
              0.1,
            )}
            {number(
              "Migration / integration (% of rebuild)",
              "migrationCostPct",
              true,
              300,
              1,
            )}
            {number(
              "Rollout duration (months, 1–60)",
              "rolloutMonths",
              false,
              60,
            )}
            {number(
              "Contract exit delay (months)",
              "contractDelayMonths",
              false,
              60,
            )}
          </div>
        </div>
      )}
      <p className="rounded-lg bg-blue-50 px-4 py-3 text-xs leading-5 text-blue-700">
        {p.basis === "actual"
          ? "Client-entered cost scenario."
          : `Benchmark estimate: ${formatPct(p.itSpendPctRevenue, 1)} of client revenue for IT; ${formatPct(p.cotsShareItBudget)} allocated to COTS / SaaS and ${formatPct(p.customShareItBudget)} to custom applications.`}{" "}
        Replacing {formatPct(p.replacementPct)} is a scenario assumption
        measured by annual cost, subject to application-level feasibility. It is
        not a claim that this share of applications can be replaced.
      </p>
      <p className="text-xs leading-5 text-slate-600">
        Selected scenario: new running cost {formatPct(p.runningCostPct)} of
        replaced annual cost; rebuild {p.rebuildCostMultiple}× replaced annual
        cost; migration {formatPct(p.migrationCostPct)} of rebuild cost.
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Current software cost / yr", result.total],
          ["Net savings / yr at full rollout", result.annualSavings],
          ["One-time rebuild + migration", result.investment],
          ["36-month net benefit", result.threeYearNet],
        ].map(([label, value]) => (
          <div
            key={String(label)}
            className="rounded-lg border border-slate-200 p-4"
          >
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-2 text-xl font-semibold">{eur(Number(value))}</p>
          </div>
        ))}
      </div>
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        {[
          ["COTS / SaaS baseline", eur(result.cots)],
          ["Custom software baseline", eur(result.custom)],
          ["Cost retired after replacement", eur(result.replacedCost)],
          ["Retained software cost / yr", eur(result.retainedCost)],
          ["New software running cost / yr", eur(result.newRunningCost)],
          [
            "Total future software cost / yr",
            eur(result.retainedCost + result.newRunningCost),
          ],
          ["Rebuild investment", eur(result.rebuildCost)],
          ["Migration / integration", eur(result.migrationCost)],
          [
            "Payback from project start",
            result.paybackMonth
              ? `${result.paybackMonth} months`
              : "Not reached within 120 months",
          ],
          [
            "Cost reduction at full rollout",
            result.total ? formatPct(result.annualSavings / result.total) : "—",
          ],
        ].map(([label, value]) => (
          <div
            key={label}
            className="flex justify-between gap-3 border-b border-slate-100 pb-2"
          >
            <dt className="text-slate-500">{label}</dt>
            <dd className="text-right font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="overflow-x-auto">
        <h3 className="mb-3 text-sm font-semibold">Three-year cash flow</h3>
        <table className="w-full text-right text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500">
              <th className="py-2 text-left">Period</th>
              <th>Avoided costs</th>
              <th>New running costs</th>
              <th>Rebuild + migration</th>
              <th>Net benefit</th>
              <th>Cumulative</th>
            </tr>
          </thead>
          <tbody>
            {result.years.map((y) => (
              <tr key={y.year} className="border-b border-slate-100">
                <th className="py-3 text-left">Year {y.year}</th>
                <td>{eur(y.avoidedCost)}</td>
                <td>{eur(y.runningCost)}</td>
                <td>{eur(y.deliveryCost)}</td>
                <td>{eur(y.net)}</td>
                <td>{eur(y.cumulative)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <h3 className="text-sm font-semibold">Replacement sensitivity</h3>
        <div className="mt-2 grid grid-cols-3 gap-3">
          {[0.8, 0.85, 0.9].map((pct) => {
            const r = computeSoftware(input, { ...p, replacementPct: pct });
            return (
              <div key={pct} className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs text-slate-500">
                  {formatPct(pct)} replaced
                </p>
                <p className="mt-1 font-semibold">
                  {eur(r.annualSavings)} / yr
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {eur(r.threeYearNet)} over 36 months
                </p>
              </div>
            );
          })}
        </div>
      </div>
      <p className="text-xs leading-5 text-slate-500">
        Savings = replaced annual cost − new annual running cost. Rollout is
        linear over {p.rolloutMonths} months; old contracts retire{" "}
        {p.contractDelayMonths} months later. New running costs start during
        rollout, so dual-running costs are included. Investment is spread across
        rollout. Values are undiscounted, before tax, with no inflation or
        revenue uplift. Running cost covers AI usage, hosting, support, security
        and maintenance.
      </p>
      <div className="rounded-lg border border-slate-200 p-4 text-xs leading-5 text-slate-600">
        <h3 className="font-semibold text-slate-800">
          Enterprise benchmarks &amp; assumptions
        </h3>
        <ul className="mt-2 space-y-2">
          {SOFTWARE_SOURCES.map((s) => (
            <li key={s.url}>
              <a
                href={s.url}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-blue-700 underline"
              >
                {s.title}
              </a>
              : {s.note}
            </li>
          ))}
        </ul>
        <p className="mt-3">
          Initial defaults of 15% custom-software allocation, 30% new running
          cost, 1.0× rebuild cost and 15% migration allowance are editable
          planning assumptions, not published benchmarks. Validate the scenario
          against the client&apos;s software inventory, contracts, delivery
          estimates and industry requirements.
        </p>
        <p className="mt-2 font-medium">
          Process and software benefits are shown separately. Reconcile IT
          payroll and custom-development costs before adding the two business
          cases together.
        </p>
      </div>
    </section>
  );
}
