"use client";
import { useState, type ReactNode } from "react";
import {
  choices,
  fieldResult,
  fieldSchema,
  scenarios,
  type FieldData,
  type Team,
} from "@/lib/tenancy/fieldService";

const eur = (n: number) =>
  n.toLocaleString("en-IE", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  });
const num = (n: number) =>
  n.toLocaleString("en-GB", { maximumFractionDigits: 1 });
const pay = (m: number | null) =>
  m === null ? "Beyond term" : num(m) + " months";
const pct = (x: number) => num(x) + "%";

function Table({
  title,
  columns,
  rows,
}: {
  title: string;
  columns: string[];
  rows: ReactNode[][];
}) {
  return (
    <section className="tc-card">
      <h3>{title}</h3>
      <div
        tabIndex={0}
        role="region"
        aria-label={title}
        className="overflow-auto"
      >
        <table className="w-full text-right tabular-nums">
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col}>{col}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {row.map((v, j) => (
                  <td key={j}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
function Report({ data: d }: { data: FieldData }) {
  const a = fieldResult(d);
  const max = Math.max(...a.series, 1),
    min = Math.min(...a.series, 0);
  const y = (n: number) => 146 - (136 * (n - min)) / (max - min);
  const line = a.series
    .map((v, i) => [(i * 600) / (a.series.length - 1), y(v)].join(","))
    .join(" ");
  return (
    <div className="space-y-4">
      <section className="tc-hero">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>
            {scenarios[d.scenario]} · {d.mode}
          </span>
          <span>
            {a.rows.length} teams · {num(a.sites)} sites · {num(a.n)} orders /
            year
          </span>
        </div>
        <div className="mt-5 grid gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(170px,100%),1fr))]">
          {[
            ["Annual savings", eur(a.save)],
            ["Savings rate", pct(a.pct)],
            [d.years + "-year NPV", eur(a.npv)],
            ["Payback", pay(a.pay)],
          ].map(([label, v]) => (
            <div key={label}>
              <div>{label}</div>
              <strong className="mt-1 block text-2xl">{v}</strong>
            </div>
          ))}
        </div>
      </section>
      <div className="grid gap-4 @4xl:grid-cols-2">
        <section className="tc-card">
          <h3>Cumulative cash flow</h3>
          <svg
            role="img"
            aria-label={
              "From " +
              eur(-a.start) +
              " to " +
              eur(a.cum) +
              " in " +
              d.years +
              " years"
            }
            viewBox="0 0 600 156"
            className="my-4 w-full"
          >
            <polygon
              points={"0," + y(0) + " " + line + " 600," + y(0)}
              fill="#d8f4f0"
            />
            <path
              d={"M0 " + y(0) + "h600"}
              stroke="#64748b"
              strokeDasharray="5 6"
              strokeWidth="2"
            />
            <polyline
              points={line}
              fill="none"
              stroke="#007870"
              strokeWidth="4"
            />
          </svg>
          <div className="flex flex-wrap justify-between gap-2">
            <span>Start · {eur(-a.start)}</span>
            <strong>
              Year {d.years} · {eur(a.cum)}
            </strong>
          </div>
          <p className="mt-3">
            Cutover after {d.delay} months · Discount rate {pct(d.disc)} · ROI{" "}
            {a.roi === null ? "n/a" : pct(a.roi)}
          </p>
        </section>
        <section className="tc-card">
          <h3>Annual operating cost</h3>
          {(
            [
              ["Current delivery", a.c],
              ["NSC and retained costs", a.after],
            ] as const
          ).map(([label, v]) => (
            <div className="mt-4" key={label}>
              <div className="flex flex-wrap justify-between gap-2">
                <span>{label}</span>
                <strong>{eur(v)}</strong>
              </div>
              <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: (100 * v) / Math.max(a.c, a.after) + "%",
                    background:
                      label === "Current delivery" ? "#103458" : "#00827c",
                  }}
                />
              </div>
            </div>
          ))}
          <p className="mt-4">
            Break-even variable price of {eur(a.ceiling)} per order after
            retained costs and fixed fees.
          </p>
        </section>
      </div>
      <Table
        title="Scenario comparison"
        columns={["Scenario", "Annual savings", "Year 1 net", "Payback", "NPV"]}
        rows={scenarios.map((label, i) => {
          const v = fieldResult(d, i);
          return [
            i === d.scenario ? <strong>{label}</strong> : label,
            eur(v.save),
            eur(v.y1),
            pay(v.pay),
            eur(v.npv),
          ];
        })}
      />
      <Table
        title="Cash flow"
        columns={[
          "Period",
          "Current cost",
          "New cost",
          "Net cash",
          "Cumulative",
          "Discounted",
        ]}
        rows={[
          ["Transition", "—", "—", eur(-a.start), eur(-a.start), eur(-a.start)],
          ...a.years.map((t) => [
            "Year " + t.y,
            eur(t.current),
            eur(t.cost),
            eur(t.flow),
            eur(t.cum),
            eur(t.pv),
          ]),
        ]}
      />
      <Table
        title="Team economics before central governance"
        columns={[
          "Team",
          "Orders",
          "Current",
          "NSC fees",
          "Retained",
          "Savings",
        ]}
        rows={a.rows.map((t) => [
          t.name,
          num(t.n),
          eur(t.c),
          eur(t.provider),
          eur(t.ret),
          eur(t.diff),
        ])}
      />
      <Table
        title="Annual cost bridge"
        columns={["Component", "EUR per year", "EUR per order"]}
        rows={(
          [
            ["Current delivery", a.c],
            ["Economies of scale", -a.scale],
            ["Shared utilisation", -a.pool],
            ["AI automation", -a.ai],
            [
              d.mode === "Rate card"
                ? "Rate card reconciliation"
                : "Pricing adjustment",
              a.adj,
            ],
            ["Retained incl. governance", a.ret],
            ["New annual cost", a.after],
          ] as const
        ).map(([l, v]) => [l, eur(v), (v / a.n).toFixed(2)])}
      />
      <Table
        title="Service levels"
        columns={["Measure", "Current", "Proposed", "Change"]}
        rows={[
          [
            "Formal coverage",
            pct((a.formalN / a.n) * 100),
            pct((a.formalN2 / a.n) * 100),
            num(a.formalGain) + " orders",
          ],
          [
            "On-time response",
            pct((a.attN / a.n) * 100),
            pct((a.attN2 / a.n) * 100),
            num(a.met) + " orders",
          ],
          [
            "Downtime",
            num(a.down) + " h",
            num(a.down2) + " h",
            num(-a.hours) + " h",
          ],
          ...a.rows.map((t) => [
            t.name,
            t.window + " · " + t.response + " h",
            t.future + " · " + t.response2 + " h",
            num(t.revisit) + " first fixes gained",
          ]),
        ]}
      />
      <section className="tc-card">
        <h3>Forecast basis</h3>
        <p>
          Productivity value of {eur(a.value)} from {num(a.hours)} avoided
          incident-hours is excluded from cash savings. Response goals may
          differ. Cash flows use monthly discounting and begin after cutover.
        </p>
        <p className="mt-2">
          Volume change {pct(d.growth)} · Baseline inflation {pct(d.infl)} · NSC
          indexation {pct(d.index)} · Governance {eur(d.gov)} per year
        </p>
        <p className="mt-2 whitespace-pre-wrap">{d.context}</p>
      </section>
      {a.rows.map((t, i) => (
        <section className="tc-card" key={i}>
          <h3>{t.name}</h3>
          <p>
            {t.scope} · {t.region} · {t.sites} sites · {t.equipment}
          </p>
          <p>
            {t.field} field FTEs · {t.ops} office FTEs · Utilisation{" "}
            {pct(t.util)} → {pct(t.target)}
          </p>
          <p>
            Break-fix {num(t.fix)} · IMAC {num(t.imac)} · Projects{" "}
            {num(t.projects)}{" "}
            {d.mode === "Rate card" &&
              " · Rates " + [t.rate, t.move, t.job].map(eur).join(" / ")}
          </p>
          <p>
            Field labour {eur(t.f)} · Office {eur(t.b)} · Parts {eur(t.p)} ·
            Other {eur(t.o)}
          </p>
          <p>
            First-time fix {pct(t.first)} → {pct(t.first2)} · Mean restore time{" "}
            {t.mttr} → {t.mttr2} h
          </p>
          <p className="whitespace-pre-wrap">{t.notes}</p>
        </section>
      ))}
    </div>
  );
}
const teamSections = {
  "Teams & scope": {
    name: "Team name",
    scope: "Service scope",
    region: "Country or territory",
    equipment: "Equipment in scope",
    sites: "Sites served",
    field: "Field engineer FTEs",
    ops: "Back-office FTEs",
    util: "Current utilisation (%)",
    fix: "Break-fix tickets",
    imac: "IMAC tickets",
    projects: "Project work orders",
    notes: "Coverage, exclusions and skills",
  },
  "Current costs": {
    basis: "Baseline method",
    total: "All-in cost (€)",
    fp: "Field labour (%)",
    op: "Back office (%)",
    pp: "Parts and logistics (%)",
    fe: "Loaded €/field FTE",
    bo: "Loaded €/office FTE",
    parts: "Parts and logistics (€)",
    other: "Travel, tools and other (€)",
  },
  "Current SLAs": {
    window: "Service hours",
    response: "Response goal (h)",
    formal: "Formal coverage (%)",
    att: "On-time response (%)",
    first: "First-time fix (%)",
    mttr: "Mean restore time (h)",
    impacted: "With downtime (%)",
    hour: "Value per incident-hour (€)",
  },
  Pricing: {
    rate: "Break-fix €/ticket",
    move: "IMAC €/ticket",
    job: "Project €/order",
    fixed: "Annual fixed fee (€)",
    extra: "Retained costs per year (€)",
  },
  "Proposed SLAs": {
    future: "Service hours",
    response2: "Response goal (h)",
    formal2: "Formal coverage (%)",
    att2: "On-time response (%)",
    first2: "First-time fix (%)",
    mttr2: "Mean restore time (h)",
    target: "Pooled utilisation (%)",
  },
};
type Page = keyof typeof teamSections | "Assumptions" | "Results";
const pages: Page[] = [
  "Results",
  ...(Object.keys(teamSections) as (keyof typeof teamSections)[]),
  "Assumptions",
];
const assumptions = {
  scale: "Scale savings (%)",
  ai: "Back-office AI savings (%)",
  assist: "Field AI savings (%)",
  realise: "Scenario variation (%)",
  transition: "Transition spend (€)",
  delay: "Months to cutover",
  years: "Term (years)",
  disc: "Discount rate (%)",
  growth: "Annual volume change (%)",
  infl: "Baseline inflation (%)",
  index: "NSC indexation (%)",
  risk: "Transition variation (%)",
  stress: "Rate variation (%)",
};
export function FieldService({
  data: d,
  update,
}: {
  data: FieldData;
  update?: (value: FieldData) => void;
}) {
  const [page, setPage] = useState<Page>("Results");
  const [index, setIndex] = useState(0);
  const t = d.teams[index] || d.teams[0];
  const validation = fieldSchema.safeParse(d);
  const issue = validation.error?.issues[0];
  function fields(labels: Record<string, string>, global = false) {
    return (
      <div className="tc-fields">
        {Object.entries(labels).map(([key, label]) => {
          if (
            page === "Current costs" &&
            (t.basis === "Annual total"
              ? ["fe", "bo", "parts", "other"]
              : ["total", "fp", "op", "pp"]
            ).includes(key)
          )
            return null;
          if (
            page === "Pricing" &&
            (d.mode === "Rate card"
              ? key === "adjust"
              : ["rate", "move", "job"].includes(key))
          )
            return null;
          const value = global
            ? d[key as keyof FieldData]
            : t[key as keyof Team];
          const options = choices[key as keyof typeof choices];
          const change = (v: string | number) =>
            update?.(
              global
                ? { ...d, [key]: v }
                : {
                    ...d,
                    teams: d.teams.map((team) =>
                      team === t ? { ...team, [key]: v } : team,
                    ),
                  },
            );
          return (
            <label className="portal-label" key={key}>
              {label}
              {options ? (
                <select
                  className="portal-input"
                  value={String(value)}
                  onChange={(e) => change(e.target.value)}
                >
                  {options.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              ) : typeof value === "number" ? (
                <input
                  className="portal-input"
                  type="number"
                  step="any"
                  value={Number.isFinite(value) ? value : ""}
                  onChange={(e) => change(e.target.valueAsNumber)}
                />
              ) : ["context", "notes"].includes(key) ? (
                <textarea
                  className="portal-input"
                  maxLength={1200}
                  value={String(value)}
                  onChange={(e) => change(e.target.value)}
                />
              ) : (
                <input
                  className="portal-input"
                  maxLength={100}
                  value={String(value)}
                  onChange={(e) => change(e.target.value)}
                />
              )}
            </label>
          );
        })}
      </div>
    );
  }
  function add(duplicate: boolean) {
    const item: Team = duplicate
      ? { ...t, name: t.name.slice(0, 94) + " copy" }
      : {
          ...t,
          name: "Team " + (d.teams.length + 1),
          region: "",
          equipment: "",
          notes: "",
          sites: 1,
          field: 0,
          ops: 0,
          fix: 0,
          imac: 0,
          projects: 0,
          fe: 0,
          bo: 0,
          parts: 0,
          other: 0,
          total: 0,
          fixed: 0,
          extra: 0,
        };
    update?.({ ...d, teams: [...d.teams, item] });
    setIndex(d.teams.length);
    setPage("Teams & scope");
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 text-xl tracking-tight text-[#103458]">
          <svg
            width="35"
            height="35"
            viewBox="0 0 40 40"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="20" cy="20" r="13.8" stroke="#103458" strokeWidth="3" />
            <ellipse
              cx="20"
              cy="20"
              rx="20"
              ry="7.5"
              transform="rotate(-38 20 20)"
              stroke="#009d97"
              strokeWidth="3"
            />
            <circle cx="34" cy="8" r="3.7" fill="#009d97" />
          </svg>
          <b>nsc</b>global
        </div>
        {update && (
          <div className="tc-tabs print-hide">
            {scenarios.map((s, i) => (
              <button
                key={s}
                aria-pressed={i === d.scenario}
                onClick={() => update({ ...d, scenario: i })}
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>
      {update && (
        <div className="tc-tabs print-hide">
          {pages.map((p) => (
            <button
              key={p}
              aria-pressed={p === page}
              onClick={() => setPage(p)}
            >
              {p}
            </button>
          ))}
        </div>
      )}
      {issue && (
        <p role="alert" className="rounded-lg bg-amber-50 p-4 text-amber-950">
          {issue.path.map((k) => (typeof k === "number" ? k + 1 : k)).join(" ")}{" "}
          {issue.message}
        </p>
      )}
      {page !== "Results" && (
        <section className="tc-card print-hide">
          <h3>{page}</h3>
          {page === "Assumptions" ? (
            <>
              {fields(assumptions, true)}
              <p className="mt-4">
                Scale applies to parts and overhead. Pooling preserves
                productive workload. AI applies to back-office costs and
                remaining field costs. Rate card pricing replaces these
                estimated savings.
              </p>
            </>
          ) : (
            <>
              {page === "Teams & scope" &&
                fields(
                  { context: "Period, data sources and assumptions" },
                  true,
                )}
              {page === "Pricing" &&
                fields(
                  {
                    mode: "Pricing method",
                    adjust: "Commercial adjustment (%)",
                    strand: "Stranded share (%)",
                    gov: "Central governance (€)",
                  },
                  true,
                )}
              <div className="my-4 flex flex-wrap items-end gap-2 border-y border-slate-200 py-3">
                <label className="portal-label min-w-0 flex-1 basis-44">
                  Field team
                  <select
                    className="portal-input"
                    value={index}
                    onChange={(e) => setIndex(+e.target.value)}
                  >
                    {d.teams.map((team, i) => (
                      <option value={i} key={i}>
                        {i + 1}. {team.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="portal-secondary"
                  disabled={d.teams.length >= 50}
                  onClick={() => add(false)}
                >
                  Add team
                </button>
                <button
                  className="portal-secondary"
                  disabled={d.teams.length >= 50}
                  onClick={() => add(true)}
                >
                  Duplicate
                </button>
                <button
                  className="portal-secondary"
                  disabled={d.teams.length === 1}
                  onClick={() => {
                    if (
                      confirm("Remove " + t.name + " and all its assumptions?")
                    ) {
                      update?.({ ...d, teams: d.teams.filter((x) => x !== t) });
                      setIndex(0);
                    }
                  }}
                >
                  Remove
                </button>
              </div>
              {fields(teamSections[page])}
            </>
          )}
          {validation.success && (
            <p
              className="mt-4 border-t border-slate-200 pt-4 font-semibold"
              aria-live="polite"
            >
              Annual savings · {eur(fieldResult(d).save)}
            </p>
          )}
        </section>
      )}
      {validation.success && (
        <div className={page === "Results" ? "" : "hidden print:block"}>
          <Report data={d} />
        </div>
      )}
    </div>
  );
}
