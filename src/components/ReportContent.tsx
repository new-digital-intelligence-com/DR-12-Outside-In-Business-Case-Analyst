/* eslint-disable @next/next/no-img-element -- Client logos are validated inline images used by Chromium printing. */
import type {
  AiEmployeeLinks,
  AssessmentResult,
  CompanyInput,
} from "@/lib/types";
import BusinessCaseSummary from "./BusinessCaseSummary";
import PriorityMatrix from "./PriorityMatrix";
import WaveTimeline from "./WaveTimeline";
import MonthlyChart from "./MonthlyChart";
import AiOpportunityTable from "./AiOpportunityTable";
import { formatEur } from "@/lib/format";
import SoftwareBusinessCase from "./SoftwareBusinessCase";
import type { SoftwareParameters } from "@/lib/software";
import { formatValue, type ModelSnapshot } from "@/lib/models/definition";
import { OutputPreview } from "./models/ModelFields";

export default function ReportContent({
  input,
  result,
  aiEmployees,
  logo,
  software,
  customModel,
}: {
  input: CompanyInput;
  result: AssessmentResult;
  /** Reusable AI employee templates, best fit first for each sub-function. */
  aiEmployees?: AiEmployeeLinks | null;
  logo?: string | null;
  software?: SoftwareParameters;
  customModel?: ModelSnapshot;
}) {
  return (
    <div id="report-root" className="space-y-8 bg-slate-50 p-1">
      {logo && (
        <img
          src={logo}
          alt={`${input.companyName} logo`}
          className="hidden h-16 max-w-64 object-contain print:block"
        />
      )}
      <div className="hidden print:block">
        <h2 className="text-lg font-semibold text-slate-900">
          {input.companyName} — AI Opportunity Assessment
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          {input.industryL1} · {input.industrySegment} ·{" "}
          {formatEur(input.revenueEur, { compact: true })} revenue
        </p>
      </div>
      <section>
        <p className="text-xs font-semibold tracking-widest text-blue-700">
          BUSINESS CASE / 01
        </p>
        <h2 className="mb-4 mt-1 text-xl font-semibold">
          Agentic process transformation
        </h2>
        <BusinessCaseSummary result={result} />
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <h3 className="text-sm font-semibold text-slate-800">
          Function prioritization matrix
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          All {result.functions.length} sub-functions, positioned by size ×
          strategic importance against AI capability.
        </p>
        {/* The chart keeps a readable minimum width, so on phones it scrolls inside the card. */}
        <p className="mt-1 text-xs text-slate-400 md:hidden print:hidden">
          Swipe sideways to see the whole chart.
        </p>
        <div className="mt-4">
          <PriorityMatrix functions={result.functions} />
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <h3 className="text-sm font-semibold text-slate-800">
          Sequencing &amp; phasing
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          {result.waves.length} waves over{" "}
          {Math.max(...result.waves.map((w) => w.goLiveMonth))} months, highest
          priority score first.
        </p>
        <div className="mt-4">
          <WaveTimeline waves={result.waves} />
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <h3 className="text-sm font-semibold text-slate-800">
          Month-by-month cost &amp; savings
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          36-month view of gross savings, margin on revenue uplift, AI running
          cost, implementation cost and cumulative net P&amp;L.
        </p>
        <div className="mt-4">
          <MonthlyChart monthly={result.monthly} />
        </div>
      </section>

      <section
        className="print-breakable rounded-xl border border-slate-200 bg-white p-4 sm:p-6"
        data-ai-employees-source={aiEmployees?.source}
        data-ai-employees-version={aiEmployees?.catalogVersion}
      >
        <div className="print:break-inside-avoid print:break-after-avoid">
          <h3 className="text-sm font-semibold text-slate-800">
            Priority functions &amp; reusable AI employee templates
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            All {result.functions.length} sub-functions in one table, ranked by
            priority. The top 10 are highlighted first. AI employee
            examples/templates are listed best fit first.
          </p>
        </div>
        <div className="mt-4">
          <AiOpportunityTable
            functions={result.functions}
            aiEmployees={aiEmployees}
          />
        </div>
      </section>

      <SoftwareBusinessCase input={input} parameters={software} />
      {customModel && (
        <section className="print-breakable space-y-4 rounded-xl border border-slate-200 bg-white p-5 [overflow-wrap:anywhere] print:break-before-page">
          <p className="text-xs font-semibold tracking-widest text-blue-700">CUSTOM MODEL · V{customModel.revision}</p>
          <h2 className="text-xl font-semibold">{customModel.definition.name}</h2>
          <p className="text-sm text-slate-600">{customModel.definition.description}</p>
          <p className="text-xs text-slate-500">This scenario is separate from the process and software totals.</p>
          <OutputPreview definition={customModel.definition} />
          <h3 className="text-sm font-semibold">Parameters</h3>
          <dl className="divide-y divide-slate-100">
            {customModel.definition.parameters.map(p => (
              <div key={p.key} className="flex justify-between gap-4 py-2 text-sm print:break-inside-avoid">
                <dt>{p.label} <code className="text-xs text-slate-500">({p.key})</code></dt>
                <dd className="text-right font-medium tabular-nums">{formatValue(p.value, p.unit)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}
