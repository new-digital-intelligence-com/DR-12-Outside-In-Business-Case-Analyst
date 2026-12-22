"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- Workspace changes reset private data. */
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/AuthProvider";
import { portalFetch } from "@/lib/portal/client";
import {
  starter,
  type Dashboard,
  type Tool,
  type Case,
  linkMessage,
  toolName,
} from "@/lib/tenancy/types";
import { fieldSchema } from "@/lib/tenancy/fieldService";
import {
  modelError,
  setValues,
  type ModelSnapshot,
} from "@/lib/models/definition";
import {
  ParameterValues,
  OutputPreview,
  DefinitionEditor,
  useUnsaved,
} from "../models/ModelFields";
import { FieldService } from "./FieldService";
import { Heading, type Run } from "./Management";
import { route } from "./routing";

// Only numeric sample inputs survive the sign-in transition. Never cache a tenant record here.
function SampleValues({
  tool,
  edit,
  scope,
}: {
  tool: Tool;
  edit: (tool: Tool) => void;
  scope: "case" | "tool";
}) {
  const { session } = useAuth();
  const key = "sample-inputs:" + scope;
  const [pending, setPending] = useState<number[] | null>(() => {
    if (!session || tool.kind !== "formula" || typeof window === "undefined")
      return null;
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || "null");
      if (
        saved?.expires > Date.now() &&
        saved.keys === tool.data.parameters.map((p) => p.key).join(",") &&
        Array.isArray(saved.values) &&
        saved.values.every(Number.isFinite)
      )
        return saved.values;
    } catch {}
    return null;
  });
  useEffect(() => {
    if (session || tool.kind !== "formula" || modelError(tool.data)) return;
    try {
      if (JSON.stringify(tool) === JSON.stringify(starter())) {
        sessionStorage.removeItem(key);
        return;
      }
      sessionStorage.setItem(
        key,
        JSON.stringify({
          keys: tool.data.parameters.map((p) => p.key).join(","),
          values: tool.data.parameters.map((p) => p.value),
          expires: Date.now() + 1800000,
        }),
      );
    } catch {}
  }, [session, tool, key]);
  if (
    !pending ||
    tool.kind !== "formula" ||
    pending.length !== tool.data.parameters.length
  )
    return null;
  function clear() {
    setPending(null);
    sessionStorage.removeItem(key);
  }
  return (
    <div className="print-hide flex flex-wrap items-center gap-2 rounded-xl bg-blue-50 p-4">
      <span>Sample values from before sign-in are available.</span>
      <button
        className="portal-secondary"
        onClick={() => {
          edit({ kind: "formula", data: setValues(tool.data, pending) });
          clear();
        }}
      >
        Restore sample values
      </button>
      <button className="portal-secondary" onClick={clear}>
        Discard
      </button>
    </div>
  );
}
function invalid(t: Tool) {
  return t.kind === "formula"
    ? !!modelError(t.data)
    : !fieldSchema.safeParse(t.data).success;
}
function Calculator({
  tool,
  edit,
  structure,
}: {
  tool: Tool;
  edit?: (t: Tool) => void;
  structure?: boolean;
}) {
  if (tool.kind === "field-service")
    return (
      <FieldService
        data={tool.data}
        update={
          edit ? (data) => edit({ kind: "field-service", data }) : undefined
        }
      />
    );
  if (structure && edit)
    return (
      <DefinitionEditor
        value={tool.data}
        onChange={(data) => edit({ kind: "formula", data })}
      />
    );
  return (
    <>
      <section className="tc-card">
        <h2>{tool.data.name}</h2>
        <p className="mb-4">{tool.data.description}</p>
        {edit ? (
          <ParameterValues
            definition={tool.data}
            onChange={(data) => edit({ kind: "formula", data })}
          />
        ) : (
          <div className="tc-fields">
            {tool.data.parameters.map((p) => (
              <div key={p.key}>
                <p>{p.label}</p>
                <strong>
                  {p.value.toLocaleString()} {p.unit}
                </strong>
              </div>
            ))}
          </div>
        )}
      </section>
      <OutputPreview definition={tool.data} />
    </>
  );
}
function download(tool: Tool) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(tool, null, 2)], { type: "application/json" }),
  );
  a.download = toolName(tool).replace(/[^a-z0-9-]+/gi, "-") + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function ToolEditor({ d, run }: { d: Dashboard; run: Run }) {
  const { session } = useAuth();
  const ws = d.workspace;
  const [tool, setTool] = useState(d.tool!);
  const [models, setModels] = useState<ModelSnapshot[]>([]);
  const [source, setSource] = useState("");
  const [error, setError] = useState("");
  const [structure, setStructure] = useState(false);
  const dirty = JSON.stringify(d.tool) !== JSON.stringify(tool);
  useUnsaved(dirty && !!session);
  useEffect(() => {
    if (!session) return;
    void portalFetch<{ models: ModelSnapshot[] }>("/api/models?approved")
      .then((r) => setModels(r.models))
      .catch((e) => setError(e.message));
  }, [session]);
  function stage(value: Tool, name: string) {
    if (dirty && !confirm("Replace your unsaved changes in this preview?"))
      return;
    setTool(value);
    setSource(name);
    setStructure(false);
  }
  return (
    <>
      <Heading
        label={ws.name + " · Version " + d.revision}
        title="Business case tool"
        detail="Check the inputs and results before approving. Changes apply to new assessments. Existing assessments keep their own copy."
      />
      <section className="tc-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2>{toolName(tool)}</h2>
          <button
            className="portal-secondary"
            onClick={() => download(tool)}
            disabled={invalid(tool)}
          >
            Download tool JSON
          </button>
        </div>
        <details>
          <summary>Upload or import a tool</summary>
          <p className="my-3">
            Choose a formula tool JSON file
            {ws.id === "nsc-global"
              ? " or the original NSC HTML or standard case JSON file"
              : ""}
            . Files are checked before preview. For spreadsheets, first upload
            and approve a model in your personal library.
          </p>
          <label className="portal-label">
            Upload and check
            <input
              className="portal-input"
              type="file"
              accept={ws.id === "nsc-global" ? ".json,.html" : ".json"}
              disabled={!session}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                setError("");
                try {
                  if (!file.size || file.size > 600000)
                    throw new Error("Choose a non-empty file under 600 KB.");
                  const raw = await file.text();
                  await run({ action: "check", raw }, "", (response) => {
                    if (response.tool) stage(response.tool, file.name);
                  });
                } catch (err) {
                  setError((err as Error).message);
                }
              }}
            />
          </label>
          {models.length > 0 && (
            <label className="portal-label mt-3">
              Approved model from your library
              <select
                className="portal-input"
                value=""
                onChange={(e) => {
                  const m = models.find((m) => m.id === e.target.value);
                  if (m)
                    stage(
                      { kind: "formula", data: m.definition },
                      m.definition.name,
                    );
                }}
              >
                <option value="">Select a model…</option>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.definition.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <a
            className="portal-secondary mt-3"
            href="/?view=models&start=upload"
          >
            Open model upload
          </a>
        </details>
        {source && (
          <p role="status" className="rounded-lg bg-blue-50 p-3">
            {source} · Checked preview.{" "}
            {dirty
              ? "Review and approve to replace the current tool."
              : "Matches the active tool."}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="flex flex-wrap gap-2">
          {tool.kind === "formula" && (
            <button
              className="portal-secondary"
              onClick={() => setStructure(!structure)}
            >
              {structure ? "Edit values" : "Edit fields and formulas"}
            </button>
          )}
          {dirty && (
            <button
              className="portal-secondary"
              onClick={() => {
                setTool(d.tool!);
                setSource("");
              }}
            >
              Discard changes
            </button>
          )}
          <button
            className="portal-primary"
            disabled={!session || !dirty || invalid(tool)}
            onClick={() => {
              if (
                confirm(
                  "Approve " +
                    toolName(tool) +
                    " for all new assessments at " +
                    ws.name +
                    "?",
                )
              )
                void run(
                  { action: "tool", tool, revision: d.revision },
                  "Tool and parameters saved.",
                );
            }}
          >
            Approve tool and parameters
          </button>
        </div>
      </section>
      <SampleValues tool={tool} edit={setTool} scope="tool" />
      <Calculator
        key={source}
        tool={tool}
        edit={setTool}
        structure={structure}
      />
    </>
  );
}

function Sharing({ item, d, run }: { item: Case; d: Dashboard; run: Run }) {
  const [to, setTo] = useState("");
  const [copy, setCopy] = useState("");
  const url = window.location.origin + "/?caseLink=" + item.token;
  const users = d.members.filter((m) => m.client === item.client);
  const email = linkMessage(item.title, url);
  return (
    <section className="tc-card print-hide space-y-3">
      <h2>Share with client users</h2>
      <p>
        Only users assigned to this client and its administrators can open this
        link. Sign-in is required.
      </p>
      {users.length === 0 && (
        <a
          href={route(d.workspace.id, "roles", "&client=" + item.client)}
          className="portal-secondary"
        >
          Assign a Client User
        </a>
      )}
      {item.token ? (
        <>
          <label className="portal-label">
            Assessment link
            <input
              className="portal-input"
              readOnly
              value={url}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              className="portal-secondary"
              onClick={() =>
                void navigator.clipboard
                  .writeText(url)
                  .then(() => setCopy("Link copied."))
                  .catch(() => setCopy("Select the link and copy it manually."))
              }
            >
              Copy link
            </button>
            <a
              href={"/?caseLink=" + item.token}
              className="portal-secondary"
              target="_blank"
              rel="noreferrer"
            >
              Preview as client
            </a>
            <button
              className="portal-secondary"
              onClick={() => {
                if (
                  confirm(
                    "Withdraw this link and remove the assessment from client dashboards?",
                  )
                )
                  void run(
                    { action: "withdraw", id: item.id, version: item.version },
                    "Link withdrawn.",
                  );
              }}
            >
              Revoke link
            </button>
          </div>
          {copy && <p role="status">{copy}</p>}
          {users.length > 0 && (
            <details>
              <summary>Email link</summary>
              <label className="portal-label mt-3">
                To
                <select
                  className="portal-input"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                >
                  <option value="">Select an assigned user…</option>
                  {users.map((m) => (
                    <option key={m.email}>{m.email}</option>
                  ))}
                </select>
              </label>
              {to && (
                <div className="mt-4 space-y-3">
                  <strong>{email.subject}</strong>
                  <p className="whitespace-pre-wrap">{email.body}</p>
                  <button
                    className="portal-primary"
                    onClick={() => {
                      if (confirm("Send this email to " + to + "?"))
                        void run(
                          {
                            action: "email",
                            email: to,
                            confirmed: true,
                            token: item.token,
                            id: item.id,
                            version: item.version,
                          },
                          "Link sent to " + to + ".",
                          () => setTo(""),
                        );
                    }}
                  >
                    Confirm and send
                  </button>
                </div>
              )}
            </details>
          )}
        </>
      ) : (
        <button
          className="portal-primary"
          disabled={!users.length}
          onClick={() => {
            if (
              confirm(
                "Share this assessment with " +
                  users.map((u) => u.email).join(", ") +
                  " and future users of the same client?",
              )
            )
              void run(
                { action: "publish", id: item.id, version: item.version },
                "Link created. No email was sent.",
              );
          }}
        >
          Create client link
        </button>
      )}
    </section>
  );
}

export function CaseEditor({
  d,
  run,
  initial,
}: {
  d: Dashboard;
  run: Run;
  initial: string;
}) {
  const { session } = useAuth();
  const ws = d.workspace,
    item = d.current;
  const clients = d.clients.filter((c) => c.active);
  const [client, setClient] = useState(
    item?.client ||
      clients.find((c) => c.id === initial)?.id ||
      clients[0]?.id ||
      "",
  );
  const [title, setTitle] = useState(item?.title || "");
  const original = item?.tool || d.tool!;
  const [tool, setTool] = useState(original);
  const dirty =
    title !== (item?.title || "") ||
    JSON.stringify(tool) !== JSON.stringify(original);
  const editable = ws.manage && clients.some((c) => c.id === client);
  useUnsaved(!!session && dirty && editable);
  if (!item && !clients.length)
    return (
      <section className="tc-card">
        <h1>New assessment</h1>
        <p>Create a client before starting an assessment.</p>
        <a href={route(ws.id, "clients")} className="portal-primary mt-4">
          Create client
        </a>
      </section>
    );
  const selected = d.clients.find((c) => c.id === client);
  function save() {
    if (
      item?.published &&
      !confirm("Update the version visible to all assigned client users?")
    )
      return;
    void run(
      item
        ? {
            action: "saveCase",
            id: item.id,
            version: item.version,
            tool,
            title,
            updateShared: item.published,
          }
        : { action: "createCase", client, revision: d.revision, tool, title },
      "Assessment saved.",
      (r) => {
        if (!item && r.id)
          window.history.replaceState(
            null,
            "",
            route(ws.id, "cases", "&case=" + r.id),
          );
      },
    );
  }
  return (
    <div id="report-root" className="space-y-5">
      <Heading
        title={item?.title || "New assessment"}
        label={ws.name + " / " + (selected?.name || "Client")}
        detail={
          toolName(tool) +
          " · Tool v" +
          (item?.revision || d.revision) +
          (item
            ? " · " +
              (item.published ? "Shared" : "Draft") +
              " · Assessment v" +
              item.version
            : "")
        }
      >
        <div className="print-hide flex flex-wrap gap-2">
          <a className="portal-secondary" href={route(ws.id)}>
            All assessments
          </a>
          {item && (
            <button
              className="portal-secondary"
              disabled={invalid(tool)}
              onClick={() => window.print()}
            >
              Print / PDF
            </button>
          )}
          {editable && (
            <button
              disabled={!session || !title.trim() || invalid(tool) || !dirty}
              className="portal-primary"
              onClick={save}
            >
              {item?.published ? "Update shared assessment" : "Save draft"}
            </button>
          )}
        </div>
      </Heading>
      {editable && (
        <section className="tc-card print-hide">
          <div className="tc-fields">
            {!item && (
              <label className="portal-label">
                Client
                <select
                  className="portal-input"
                  value={client}
                  onChange={(e) => setClient(e.target.value)}
                >
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="portal-label">
              Assessment name
              <input
                required
                maxLength={100}
                className="portal-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
          </div>
          {!item && tool.kind === "field-service" && (
            <p className="mt-3">
              Starts with the workspace’s team and pricing assumptions. Review
              the example volumes and replace them with your client’s figures
              before sharing.
            </p>
          )}
        </section>
      )}
      {editable && item && !dirty && <Sharing item={item} d={d} run={run} />}
      {!editable && (
        <p className="print-hide">
          View only. Ask your administrator to change the assessment.
        </p>
      )}
      {editable && !item && (
        <SampleValues tool={tool} edit={setTool} scope="case" />
      )}
      <Calculator tool={tool} edit={editable ? setTool : undefined} />
    </div>
  );
}
