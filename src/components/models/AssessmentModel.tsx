"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/AuthProvider";
import { portalFetch } from "@/lib/portal/client";
import type { ModelSnapshot } from "@/lib/models/definition";
import { OutputPreview, ParameterValues } from "./ModelFields";

export default function AssessmentModel({
  model,
  authenticated,
  analyst,
  onChange,
}: {
  model?: ModelSnapshot;
  authenticated: boolean;
  analyst: boolean;
  onChange: (model?: ModelSnapshot) => void;
}) {
  const { session } = useAuth();
  const ndi = session?.access?.workspaces.some(
    (w) => w.id === "ndi" && w.manage && w.active,
  );
  const [models, setModels] = useState<ModelSnapshot[]>([]);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState("");
  useEffect(() => {
    if (!authenticated) return;
    let active = true;
    portalFetch<{ models: ModelSnapshot[] }>(
      "/api/models?approved" + (ndi ? "&workspace=ndi" : ""),
    )
      .then((d) => {
        if (active) setModels(d.models);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [authenticated, ndi]);
  const next = models.find((m) => m.id === selected);
  return (
    <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="text-lg font-semibold">Custom model</h2>
      <p className="text-sm leading-6 text-slate-600">
        This calculation is separate from the process and software totals.{" "}
        {analyst
          ? "Anyone with the shared assessment can see the model description, values and formulas."
          : "Changes apply to your copy of the assessment."}
      </p>
      {error && <p role="alert">{error}</p>}
      {authenticated && (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <label className="portal-label min-w-0 flex-1 basis-60">
              Approved models
              <select
                className="portal-input"
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
              >
                <option value="">
                  {models.length ? "Choose a model" : "No approved models yet"}
                </option>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.definition.name} · v{m.revision}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="portal-primary"
              disabled={!next}
              onClick={() => {
                if (
                  next &&
                  (!model ||
                    window.confirm(
                      "Replace this copy and its values with the selected model?",
                    ))
                ) {
                  onChange(next);
                  setSelected("");
                }
              }}
            >
              {model ? "Replace copy" : "Add to assessment"}
            </button>
            {model && (
              <button
                className="portal-secondary"
                onClick={() => onChange(undefined)}
              >
                Remove copy
              </button>
            )}
          </div>
          <a
            href={ndi ? "/?view=models&workspace=ndi" : "/?view=models"}
            className="text-sm font-medium text-blue-700 underline"
          >
            Model management
          </a>
        </>
      )}
      {model && (
        <div className="space-y-4 border-t border-slate-200 pt-5">
          <h3 className="font-semibold [overflow-wrap:anywhere]">
            {model.definition.name} · v{model.revision}
          </h3>
          <p className="text-sm text-slate-600 [overflow-wrap:anywhere]">
            {model.definition.description}
          </p>
          <ParameterValues
            definition={model.definition}
            onChange={(definition) => onChange({ ...model, definition })}
          />
          <OutputPreview definition={model.definition} />
        </div>
      )}
    </section>
  );
}
