"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { portalFetch } from "@/lib/portal/client";
import {
  modelError,
  type Draft,
  type ManagedModel,
} from "@/lib/models/definition";
import { NavIcon } from "../WorkspaceNav";
import { DefinitionEditor, LiveModel, useUnsaved } from "./ModelFields";
import ModelIntake from "./ModelIntake";

import { route } from "../tenancy/routing";
import { toolName, type Dashboard } from "@/lib/tenancy/types";

function modelLinks(workspace?: string) {
  const home = workspace ? route(workspace, "models") : "/?view=models";
  const url = (id: string, draft = false) =>
    home + "&model=" + id + (draft ? "&edit=1" : "");
  const scope = workspace ? "?workspace=" + encodeURIComponent(workspace) : "";
  return { home, url, scope };
}
type Change = (action: string, fields?: Record<string, unknown>) => void;

function Library({
  models,
  dashboard,
}: {
  models: ManagedModel[];
  dashboard?: Dashboard;
}) {
  const ws = dashboard?.workspace;
  const { home, url } = modelLinks(ws?.id);
  return (
    <div className="space-y-7">
      <div>
        {ws && <div className="tc-kicker">{ws.name}</div>}
        <h1 className="text-3xl font-semibold">
          {ws ? "Models" : "Model management"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          {ws
            ? "Workspace administrators can create, review and approve models together. Choose a model in Business case tool to use it for new assessments."
            : "Build a business case, review the assumptions with AI and approve a model for your assessments."}
        </p>
      </div>
      {ws && dashboard?.tool && (
        <a
          className="tc-card flex flex-wrap items-center justify-between gap-4 !border-sky-200 !bg-sky-50"
          href={route(ws.id, "tool")}
        >
          <div>
            <div className="tc-kicker">
              Active business case tool · v{dashboard.revision}
            </div>
            <h2>{toolName(dashboard.tool)}</h2>
          </div>
          <span className="portal-secondary">Configure tool →</span>
        </a>
      )}
      <div className="grid gap-4 @2xl:grid-cols-2">
        {(["create", "upload"] as const).map((method) => (
          <a
            key={method}
            href={home + "&start=" + method}
            className="group flex items-start gap-4 rounded-xl border border-slate-200 bg-white p-5 transition hover:border-blue-600"
          >
            <span className="rounded-lg bg-blue-50 p-3 text-blue-700">
              <NavIcon name={method === "create" ? "add" : "upload"} />
            </span>
            <div className="flex-1">
              <h2 className="font-semibold text-blue-700">
                {method === "create"
                  ? "Create new model"
                  : "Upload an initial model"}{" "}
                <span aria-hidden="true">→</span>
              </h2>
              <p className="mt-1 text-sm leading-6 text-slate-500">
                {method === "create"
                  ? "Start with your product, clients and the outcome you want to measure."
                  : "Use an existing file, a public web link or a worked example."}
              </p>
            </div>
          </a>
        ))}
      </div>
      <section>
        <h2 className="mb-3 text-lg font-semibold">
          {ws ? "Model library" : "Your models"}
        </h2>
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {!models.length && (
            <p className="px-6 py-10 text-center text-sm text-slate-500">
              Your drafts and approved models will appear here.
            </p>
          )}
          {models.map((m) => {
            const definition = m.active?.definition || m.draft!.definition;
            return (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-4 p-5"
              >
                <div className="min-w-0 flex-1 basis-56">
                  <div className="mb-2 flex flex-wrap gap-2 text-xs font-medium">
                    {ws && !m.workspace && (
                      <span className="rounded-md bg-slate-100 px-2 py-1 text-slate-700">
                        Private · Only you
                      </span>
                    )}
                    {m.active && (
                      <span className="rounded-md bg-emerald-50 px-2 py-1 text-emerald-800">
                        Approved · v{m.active.revision}
                      </span>
                    )}
                    {m.draft && (
                      <span className="rounded-md bg-amber-50 px-2 py-1 text-amber-900">
                        {m.active ? "Changes in review" : "Draft"}
                      </span>
                    )}
                  </div>
                  <h3 className="font-semibold [overflow-wrap:anywhere]">
                    {definition.name}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {definition.parameters.length} parameters ·{" "}
                    {definition.outputs.length} results · Updated{" "}
                    {new Date(m.updatedAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {m.active && (
                    <a href={url(m.id)} className="portal-secondary">
                      Open model
                    </a>
                  )}
                  {m.draft && (
                    <a className="portal-primary" href={url(m.id, true)}>
                      Continue review
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function ReviewEditor({
  initial,
  busy,
  change,
  revision,
}: {
  initial: Draft;
  busy: boolean;
  change: Change;
  revision: number;
}) {
  const [draft, setDraft] = useState(initial);
  const [confirm, setConfirm] = useState(false);
  const { definition, questions, suggestions, answers, feedback } = draft;
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const pending = !!feedback.trim() || answers.some((a) => a.trim());
  useUnsaved(dirty || busy);
  const fields = { definition, answers, feedback };
  const invalid = !!modelError(definition);
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-5">
      {revision > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
          <span>
            Version {revision} stays live. Approval replaces its formulas and
            parameter values with this draft.
          </span>
          <button
            className="portal-secondary"
            onClick={() => {
              if (
                window.confirm("Discard your draft and keep the live version?")
              )
                change("discard");
            }}
          >
            Discard draft
          </button>
        </div>
      )}
      <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="text-lg font-semibold">
          {questions.length ? "AI review" : "Review changes with AI"}
        </h2>
        {suggestions.length > 0 && (
          <div className="rounded-lg bg-blue-50 p-4 text-sm leading-6 text-blue-700">
            <h3 className="font-semibold">Suggestions</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {suggestions.map((s, i) => (
                <li className="[overflow-wrap:anywhere]" key={i}>
                  {s}
                </li>
              ))}
            </ul>
          </div>
        )}
        {questions.length > 0 && (
          <div className="space-y-4">
            <h3 className="text-sm font-semibold">Clarifying questions</h3>
            {questions.map((q, i) => (
              <label
                className="portal-label leading-5 [overflow-wrap:anywhere]"
                key={i}
              >
                {i + 1}. {q}
                <textarea
                  rows={2}
                  className="portal-input"
                  value={answers[i]}
                  placeholder="Answer here or adjust the model directly below"
                  maxLength={1500}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      answers: answers.map((a, j) =>
                        j === i ? e.target.value : a,
                      ),
                    })
                  }
                />
              </label>
            ))}
          </div>
        )}
        <label className="portal-label">
          Changes to make or suggestions to apply
          <textarea
            rows={2}
            className="portal-input"
            placeholder="For example, include onboarding costs in year one."
            maxLength={3000}
            value={feedback}
            onChange={(e) => setDraft({ ...draft, feedback: e.target.value })}
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button
            className="portal-primary"
            disabled={invalid}
            onClick={() => {
              setConfirm(false);
              change("revise", fields);
            }}
          >
            {pending ? "Apply answers with AI" : "Review with AI"}
          </button>
          <button
            className="portal-secondary"
            disabled={!dirty || invalid}
            onClick={() => change("save", fields)}
          >
            Save draft
          </button>
        </div>
        <p className="text-xs leading-5 text-slate-500">
          AI updates the draft from your answers and the current formulas.
          Verify each estimate before approval.
        </p>
      </section>
      <h2 className="text-lg font-semibold">Model definition</h2>
      <DefinitionEditor
        value={definition}
        onChange={(definition) => {
          setConfirm(false);
          setDraft({ ...draft, definition });
        }}
      />
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        {pending ? (
          <p className="text-sm text-amber-900">
            Apply your answers with AI or clear them before approving.
          </p>
        ) : (
          <label className="flex items-start gap-3 text-sm leading-5">
            <input
              type="checkbox"
              className="mt-1"
              checked={confirm}
              onChange={(e) => setConfirm(e.target.checked)}
            />
            I reviewed the assumptions, formulas and results. Use these values
            for any unanswered questions.
          </label>
        )}
        <div className="flex flex-wrap gap-3">
          <button
            className="portal-secondary"
            disabled={!dirty || invalid}
            onClick={() => change("save", fields)}
          >
            Save draft
          </button>
          <button
            className="portal-primary"
            disabled={invalid || pending || !confirm}
            onClick={() => change("approve", fields)}
          >
            Approve model
          </button>
        </div>
      </div>
    </fieldset>
  );
}

export default function ModelManagement({
  dashboard,
}: {
  dashboard?: Dashboard;
}) {
  const ws = dashboard?.workspace;
  const { home, url, scope } = modelLinks(ws?.id);
  const params = useSearchParams();
  const start = params.get("start");
  const id = params.get("model");
  const [models, setModels] = useState<ManagedModel[] | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState("");
  const item = models?.find((m) => m.id === id);
  const draft =
    item?.draft && (!item.active || params.has("edit")) ? item.draft : null;
  useEffect(() => {
    let active = true;
    portalFetch<{ models: ManagedModel[] }>("/api/models" + scope)
      .then((d) => {
        if (active) setModels(d.models);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [scope]);
  async function request(
    body: unknown,
    review: boolean,
    edit: boolean,
    success: string,
  ) {
    setError("");
    setMessage("");
    setWorking(review ? "Reviewing model with AI…" : "Saving…");
    try {
      const { model } = await portalFetch<{ model: ManagedModel }>(
        (review ? "/api/models/review" : "/api/models") + scope,
        review ? "POST" : "PATCH",
        body,
      );
      setModels((old) => [
        model,
        ...(old || []).filter((m) => m.id !== model.id),
      ]);
      window.history.replaceState(null, "", url(model.id, edit));
      setMessage(success);
      window.scrollTo(0, 0);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking("");
    }
  }
  const change: Change = (action, fields) =>
    void request(
      { id: item?.id, version: item?.version, action, ...fields },
      action === "revise",
      ["revise", "save", "edit"].includes(action),
      action === "approve"
        ? ws
          ? "Model approved. Open Business case tool to import it and review the defaults."
          : "Model approved. You can now use it in the Custom model tab of an assessment."
        : action === "parameters"
          ? "Parameters saved."
          : action === "revise"
            ? "Draft updated. Review the revised assumptions and results."
            : action === "discard"
              ? "Draft discarded."
              : "Draft saved.",
    );
  const busy = !!working;
  return (
    <div className="@container mx-auto max-w-5xl space-y-5 pb-12">
      {(start || id) && (
        <a
          className="inline-block text-sm font-medium text-blue-700"
          href={home}
        >
          ← {ws ? ws.name + " models" : "Model management"}
        </a>
      )}
      {(working || error || message) && (
        <p
          role={error ? "alert" : "status"}
          className={
            "rounded-lg p-4 text-sm " +
            (error
              ? "sticky top-2 z-10 bg-red-50 text-red-800"
              : working
                ? "sticky top-2 z-10 bg-blue-50 text-blue-700"
                : "bg-emerald-50 text-emerald-800")
          }
        >
          {error || working || message}
        </p>
      )}
      {!models ? (
        !error && <p>Loading models…</p>
      ) : start ? (
        <ModelIntake
          workspace={ws?.name}
          create={start === "create"}
          busy={busy}
          submit={(body) =>
            request(
              body,
              true,
              true,
              "Draft saved. Review the questions and test the calculations below.",
            )
          }
        />
      ) : !id ? (
        <Library models={models} dashboard={dashboard} />
      ) : !item ? (
        <p role="alert">This model is unavailable.</p>
      ) : (
        <div key={item.id + "-" + item.version} className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-1 basis-52">
              <p className="text-xs font-semibold tracking-widest text-blue-700">
                {draft ? "DRAFT" : "APPROVED · V" + item.active?.revision}
              </p>
              <h1 className="mt-1 text-2xl font-semibold [overflow-wrap:anywhere]">
                {(draft || item.active)!.definition.name}
              </h1>
              <p className="mt-1 text-xs text-slate-500 [overflow-wrap:anywhere]">
                Source · {item.source}
              </p>
            </div>
            {item.active &&
              (draft ? (
                <a href={url(item.id)} className="portal-secondary">
                  Open live model
                </a>
              ) : (
                <a
                  href={ws ? route(ws.id, "tool") : "/"}
                  className="portal-secondary"
                >
                  {ws ? "Business case tool →" : "Go to assessments →"}
                </a>
              ))}
          </div>
          {draft ? (
            <ReviewEditor
              initial={draft}
              busy={busy}
              change={change}
              revision={item.active?.revision || 0}
            />
          ) : (
            item.active && (
              <>
                {item.draft && (
                  <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
                    A separate draft is in progress. Changes to live values will
                    not update that draft.{" "}
                    <a className="underline" href={url(item.id, true)}>
                      Continue review
                    </a>
                  </p>
                )}
                <LiveModel
                  definition={item.active.definition}
                  save={(values) => change("parameters", { values })}
                  edit={() =>
                    item.draft
                      ? window.location.assign(url(item.id, true))
                      : change("edit")
                  }
                  busy={busy}
                />
              </>
            )
          )}
        </div>
      )}
    </div>
  );
}
