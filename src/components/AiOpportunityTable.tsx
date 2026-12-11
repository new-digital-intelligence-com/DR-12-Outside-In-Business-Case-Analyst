import type { AiEmployeeLinks, FunctionResult } from "@/lib/types";
import { formatEur, formatFte, formatPct } from "@/lib/format";
import AiEmployeeTag from "./AiEmployeeTag";

/** One complete ranked table, with the top ten visibly marked and reusable AI employee templates. */
export default function AiOpportunityTable({
  functions,
  aiEmployees,
}: {
  functions: FunctionResult[];
  aiEmployees?: AiEmployeeLinks | null;
}) {
  const ranked = [...functions].sort((a, b) => a.priorityRank - b.priorityRank);

  return (
    <>
      <div className="overflow-x-auto print:overflow-visible">
        {/* On phones each row stacks (function, then its AI Employees) instead of scrolling sideways. */}
        <table
          aria-label="All priority functions and reusable AI employee templates"
          className="w-full text-left text-sm max-sm:block sm:min-w-[980px] print:min-w-0 print:table-fixed print:text-[10px]"
        >
          <thead className="max-sm:hidden">
            <tr className="border-b border-slate-200 text-xs text-slate-500">
              <th scope="col" className="py-2 pr-3 print:w-[5%]">
                Rank
              </th>
              <th scope="col" className="py-2 pr-3 print:w-[28%]">
                Function
              </th>
              <th scope="col" className="py-2 pr-3 print:w-[5%]">
                Wave
              </th>
              <th scope="col" className="py-2 pr-3 print:w-[8%]">
                AI capability
              </th>
              <th scope="col" className="py-2 pr-3 print:w-[8%]">
                Target AI FTE
              </th>
              <th scope="col" className="py-2 pr-3 print:w-[10%]">
                Total value/yr
              </th>
              <th scope="col" className="py-2 pr-3 print:w-[36%]">
                AI employee examples/templates to be reused
              </th>
            </tr>
          </thead>
          <tbody className="max-sm:block">
            {ranked.map((f, i) => {
              const employees = aiEmployees?.byFunction[f.l2Code] ?? [];
              const topTen = i < 10;
              const value = formatEur(f.totalAnnualValueEur, { compact: true });
              return (
                <tr
                  key={f.l2Code}
                  data-priority-rank={f.priorityRank}
                  className={`border-b border-slate-100 align-top max-sm:grid max-sm:grid-cols-[2rem_minmax(0,1fr)] max-sm:py-3 ${topTen ? "bg-blue-50/60" : ""} ${i === 10 ? "border-t-2 border-t-blue-200" : ""}`}
                >
                  <td className="py-2 pr-3 text-slate-500 max-sm:row-span-2 max-sm:py-0">
                    {f.priorityRank}
                  </td>
                  <td className="py-2 pr-3 max-sm:py-0 max-sm:pr-0">
                    <span className="font-medium text-slate-800">
                      {f.l2Name}
                    </span>
                    {topTen && (
                      <span className="ml-2 inline-block rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                        Top 10
                      </span>
                    )}
                    <span className="block text-xs text-slate-400">
                      {f.l1Name}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-600 sm:hidden">
                      Wave {f.wave} · {formatPct(f.aiCapabilityPct)} AI
                      capability · {formatFte(f.targetAiFte)} AI FTE ·{" "}
                      <span className="font-medium text-slate-800">
                        {value}
                      </span>
                      /yr
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-slate-600 max-sm:hidden">
                    {f.wave}
                  </td>
                  <td className="py-2 pr-3 text-slate-600 max-sm:hidden">
                    {formatPct(f.aiCapabilityPct)}
                  </td>
                  <td className="py-2 pr-3 text-slate-600 max-sm:hidden">
                    {formatFte(f.targetAiFte)}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-3 font-medium text-slate-800 max-sm:hidden">
                    {value}
                  </td>
                  <td className="py-2 pr-3 max-sm:col-start-2 max-sm:pb-0 max-sm:pr-0 max-sm:pt-2">
                    <span className="mb-1 block text-[10px] font-medium text-slate-500 sm:hidden">
                      AI employee examples/templates to be reused
                    </span>
                    {employees.length > 0 ? (
                      <ul className="space-y-1">
                        {employees.map((e) => (
                          <li key={e.code}>
                            <AiEmployeeTag employee={e} />
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-slate-400">-</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
