"use client";
import { useEffect, useState } from "react";
import {
  evaluateModel,
  formatValue,
  modelError,
  type Definition,
} from "@/lib/models/definition";

export function useUnsaved(changed: boolean) {
  useEffect(() => {
    if (!changed) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);
}

export function ParameterValues({
  definition,
  onChange,
}: {
  definition: Definition;
  onChange: (model: Definition) => void;
}) {
  return (
    <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr))]">
      {definition.parameters.map((p, i) => (
        <label className="portal-label break-words" key={p.key}>
          {p.label} {p.unit && "(" + p.unit + ")"}
          <input
            className="portal-input tabular-nums"
            type="number"
            step="any"
            value={Number.isFinite(p.value) ? p.value : ""}
            onChange={(e) =>
              onChange({
                ...definition,
                parameters: definition.parameters.map((row, j) =>
                  i === j ? { ...row, value: e.target.valueAsNumber } : row,
                ),
              })
            }
          />
        </label>
      ))}
    </div>
  );
}

export function OutputPreview({ definition }: { definition: Definition }) {
  const error = modelError(definition);
  if (error)
    return (
      <p
        role="alert"
        className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900"
      >
        {error}
      </p>
    );
  return (
    <div
      className="divide-y divide-blue-100 rounded-xl border border-blue-100 bg-blue-50 px-5"
      aria-live="polite"
    >
      {evaluateModel(definition).map((o) => (
        <div
          key={o.key}
          className="flex flex-wrap items-center justify-between gap-2 py-4 text-blue-700 print:break-inside-avoid"
        >
          <div className="min-w-0 flex-1 basis-52">
            <p className="text-sm font-semibold [overflow-wrap:anywhere]">
              {o.label}
            </p>
            <code className="mt-1 block text-xs text-slate-600 [overflow-wrap:anywhere]">
              {o.key} = {o.formula}
            </code>
          </div>
          <strong className="max-w-full break-words text-xl font-semibold tabular-nums">
            {formatValue(o.value, o.unit)}
          </strong>
        </div>
      ))}
    </div>
  );
}

export function DefinitionEditor({
  value,
  onChange,
}: {
  value: Definition;
  onChange: (m: Definition) => void;
}) {
  function group(kind: "parameters" | "outputs") {
    const input = kind === "parameters";
    const rows = value[kind];
    const replace = (index: number, patch: Record<string, string | number>) =>
      onChange({
        ...value,
        [kind]: rows.map((row, i) =>
          i === index ? { ...row, ...patch } : row,
        ),
      });
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <h3 className="font-semibold">
          {input ? "Parameters" : "Results and formulas"}
        </h3>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          {input
            ? "Each key identifies one input in your formulas. Enter 15 for 15% and divide by 100 in the formula."
            : "Use input keys or earlier results with +, -, *, / and parentheses. For example, orders * unit_price."}
        </p>
        <div className="mt-3 divide-y divide-slate-100">
          {rows.map((row, i) => (
            <div key={i} className="flex items-end gap-2 py-3">
              <div className="grid min-w-0 flex-1 grid-cols-2 gap-3 @2xl:grid-cols-[1.4fr_1fr_0.8fr_1.2fr]">
                <label className="portal-label">
                  Label
                  <input
                    className="portal-input"
                    value={row.label}
                    maxLength={100}
                    onChange={(e) => replace(i, { label: e.target.value })}
                  />
                </label>
                <label className="portal-label">
                  Key
                  <input
                    className="portal-input font-mono"
                    value={row.key}
                    spellCheck={false}
                    maxLength={40}
                    onChange={(e) => replace(i, { key: e.target.value })}
                  />
                </label>
                <label className="portal-label">
                  Unit
                  <input
                    className="portal-input"
                    value={row.unit}
                    maxLength={30}
                    onChange={(e) => replace(i, { unit: e.target.value })}
                  />
                </label>
                {"value" in row ? (
                  <label className="portal-label">
                    Value
                    <input
                      className="portal-input"
                      type="number"
                      step="any"
                      value={Number.isFinite(row.value) ? row.value : ""}
                      onChange={(e) =>
                        replace(i, { value: e.target.valueAsNumber })
                      }
                    />
                  </label>
                ) : (
                  <label className="portal-label col-span-2 @2xl:col-span-4">
                    Formula
                    <input
                      className="portal-input font-mono"
                      spellCheck={false}
                      maxLength={300}
                      value={row.formula}
                      onChange={(e) => replace(i, { formula: e.target.value })}
                    />
                  </label>
                )}
              </div>
              <button
                className="mb-1 h-9 w-8 shrink-0 cursor-pointer rounded-lg text-lg text-slate-500 hover:bg-red-50 hover:text-red-700"
                disabled={rows.length === 1}
                aria-label={"Remove " + row.label}
                onClick={() =>
                  onChange({
                    ...value,
                    [kind]: rows.filter((_, idx) => idx !== i),
                  })
                }
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <button
          className="portal-secondary mt-2"
          disabled={rows.length >= (input ? 50 : 25)}
          onClick={() => {
            const base = { label: "", unit: "", key: "" };
            onChange({
              ...value,
              [kind]: [
                ...rows,
                input ? { ...base, value: 0 } : { ...base, formula: "" },
              ],
            });
          }}
        >
          {input ? "+ Add parameter" : "+ Add result"}
        </button>
      </section>
    );
  }
  return (
    <div className="@container space-y-4">
      <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <label className="portal-label">
          Model name
          <input
            className="portal-input"
            maxLength={100}
            value={value.name}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
          />
        </label>
        <label className="portal-label">
          What this model measures
          <textarea
            className="portal-input"
            rows={3}
            maxLength={1000}
            value={value.description}
            onChange={(e) =>
              onChange({ ...value, description: e.target.value })
            }
          />
        </label>
      </div>
      {group("parameters")}
      {group("outputs")}
      <h3 className="mt-6 font-semibold">Live preview</h3>
      <OutputPreview definition={value} />
    </div>
  );
}

export function LiveModel({
  definition,
  save,
  edit,
  busy,
}: {
  definition: Definition;
  save: (values: number[]) => void;
  edit: () => void;
  busy: boolean;
}) {
  const [current, setCurrent] = useState(definition);
  const dirty = current.parameters.some(
    (p, i) => p.value !== definition.parameters[i].value,
  );
  useUnsaved(dirty);
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-5">
      <p className="text-sm leading-6 text-slate-600 [overflow-wrap:anywhere]">
        {definition.description}
      </p>
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Parameters</h2>
          <button className="portal-secondary" disabled={dirty} onClick={edit}>
            Edit model
          </button>
        </div>
        <ParameterValues definition={current} onChange={setCurrent} />
        <div className="flex flex-wrap items-center gap-3">
          <button
            className="portal-primary"
            disabled={!dirty || !!modelError(current)}
            onClick={() => save(current.parameters.map((p) => p.value))}
          >
            Save parameters
          </button>
          {dirty && (
            <button
              className="portal-secondary"
              onClick={() => setCurrent(definition)}
            >
              Reset
            </button>
          )}
        </div>
        <p className="text-xs leading-5 text-slate-500">
          Saved values apply to future uses. Copies in existing assessments keep
          their own values.
        </p>
      </section>
      <h2 className="font-semibold">Results</h2>
      <OutputPreview definition={current} />
    </fieldset>
  );
}
