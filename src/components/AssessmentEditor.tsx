"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation honors the unsaved-change prompt. */
/* eslint-disable @next/next/no-img-element -- Client uploads are validated inline image data. */
import { useEffect, useMemo, useState } from "react";
import type { AiEmployeeLinks } from "@/lib/types";
import type {
  AssessmentData,
  PortalUser,
  SavedAssessment,
} from "@/lib/portal/types";
import { DEFAULT_SOFTWARE } from "@/lib/software";
import { computeAssessment, effectiveTotalFte } from "@/lib/calc";
import { portalFetch, downloadAssessment } from "@/lib/portal/client";
import { publishAssessment } from "@/lib/assistantStore";
import CompanyInputEditor from "./CompanyInputEditor";
import FteMappingStep from "./FteMappingStep";
import ReportContent, { ExampleDataNote } from "./ReportContent";
import SoftwareBusinessCase from "./SoftwareBusinessCase";

export default function AssessmentEditor({
  initial,
  user,
}: {
  initial: SavedAssessment;
  user: PortalUser;
}) {
  const [saved, setSaved] = useState(initial);
  const [data, setData] = useState<AssessmentData>({
    ...initial.data,
    software: initial.data.software || DEFAULT_SOFTWARE,
  });
  const [tab, setTab] = useState<"report" | "inputs" | "mapping" | "software">(
    "report",
  );
  const [original, setOriginal] = useState(false);
  const [clients, setClients] = useState<PortalUser[]>([]);
  const [clientId, setClientId] = useState(initial.clientId || "");
  const [logo, setLogo] = useState(initial.logo);
  const [status, setStatus] = useState(initial.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [mappingDirty, setMappingDirty] = useState(false);
  const [aiEmployees, setAiEmployees] = useState<AiEmployeeLinks | null>(null);
  const dirty =
    JSON.stringify(data) !==
      JSON.stringify({
        ...saved.data,
        software: saved.data.software || DEFAULT_SOFTWARE,
      }) ||
    clientId !== (saved.clientId || "") ||
    logo !== saved.logo ||
    status !== saved.status;
  const shown = original && saved.baseline ? saved.baseline : data;
  const result = useMemo(
    () => computeAssessment(shown.input, shown.assumptions, shown.parameters),
    [shown],
  );
  useEffect(() => {
    if (user.role === "analyst")
      void portalFetch<{ users: PortalUser[] }>("/api/users")
        .then((d) =>
          setClients(d.users.filter((u) => u.role === "client" && u.active)),
        )
        .catch((e) => setError(e.message));
    void portalFetch<AiEmployeeLinks>("/api/ai-employee-links")
      .then(setAiEmployees)
      .catch(() => undefined);
  }, [user.role]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty || mappingDirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, mappingDirty]);
  useEffect(() => {
    publishAssessment({
      step: tab === "mapping" ? 2 : 3,
      input: shown.input,
      assumptions: shown.assumptions,
      parameters: shown.parameters,
      software: shown.software,
    });
    return () => publishAssessment(null);
  }, [shown, tab]);
  async function save() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await portalFetch<{ assessment: SavedAssessment }>(
        `/api/assessments/${saved.id}`,
        "PATCH",
        {
          version: saved.version,
          data,
          ...(user.role === "analyst"
            ? { clientId: clientId || null, logo, status }
            : {}),
        },
      );
      setSaved(response.assessment);
      setData({
        ...response.assessment.data,
        software: response.assessment.data.software || DEFAULT_SOFTWARE,
      });
      setMessage("Changes saved. The report now uses this version.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function pdf() {
    setBusy(true);
    setError("");
    try {
      await downloadAssessment(saved.id, original);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function upload(file?: File) {
    if (!file) return;
    setError("");
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 1024 * 1024
    ) {
      setError("Choose a PNG, JPEG or WebP logo up to 1 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setLogo(String(reader.result));
    reader.onerror = () => setError("Could not read the logo.");
    reader.readAsDataURL(file);
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="flex items-center gap-4">
          {logo && (
            <img
              src={logo}
              alt={`${data.input.companyName} logo`}
              className="h-16 max-w-48 object-contain"
            />
          )}
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-700">
              {user.role === "client" ? "Your assessment" : "Client assessment"}{" "}
              · {saved.status}
            </p>
            <h1 className="mt-1 text-2xl font-semibold">
              {data.input.companyName}
            </h1>
            <p className="mt-2 text-xs text-slate-500">
              Version {saved.version} · Saved{" "}
              {new Date(saved.updatedAt).toLocaleString()}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="portal-secondary"
            disabled={busy || dirty || mappingDirty}
            onClick={() => void pdf()}
          >
            {busy
              ? "Working…"
              : original
                ? "Download original PDF"
                : "Download report"}
          </button>
          <button
            className="portal-primary"
            disabled={busy || !dirty || mappingDirty || original}
            onClick={() => void save()}
          >
            Save changes
          </button>
        </div>
      </div>
      {user.role === "analyst" && (
        <details
          className="rounded-xl border border-slate-200 bg-white p-4"
          open={saved.status === "draft"}
        >
          <summary className="cursor-pointer text-sm font-semibold">
            Client access &amp; branding
          </summary>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <label className="portal-label">
              Assigned client
              <select
                className="portal-input"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
              >
                <option value="">Select a client account</option>
                {clients.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} · {u.email}
                  </option>
                ))}
              </select>
            </label>
            <label className="portal-label">
              Availability
              <select
                className="portal-input"
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as SavedAssessment["status"])
                }
              >
                <option value="draft">Draft — analysts only</option>
                <option value="shared">
                  Shared — assigned client can review and edit
                </option>
              </select>
            </label>
            <label className="portal-label">
              Client logo (PNG / JPEG / WebP, max. 1 MB)
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="portal-input"
                onChange={(e) => void upload(e.target.files?.[0])}
              />
            </label>
          </div>
          <div className="mt-3 flex flex-wrap gap-3">
            {logo && (
              <button
                className="portal-secondary"
                onClick={() => setLogo(null)}
              >
                Remove logo
              </button>
            )}
            <a className="portal-secondary" href="/?view=accounts">
              Manage client accounts
            </a>
            {saved.status === "shared" && (
              <button
                className="portal-secondary"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(
                      `${window.location.origin}/?assessment=${saved.id}`,
                    )
                    .then(() =>
                      setMessage("Client link copied. Sign-in is required."),
                    )
                    .catch(() =>
                      setError(
                        "Copy this page URL to share it with the assigned client.",
                      ),
                    );
                }}
              >
                Copy client assessment link
              </button>
            )}
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Save changes to apply access and branding. The first shared version
            is preserved as the original analyst assessment.
          </p>
        </details>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Assessment sections" className="flex flex-wrap gap-2">
          {(
            [
              ["report", "Business case"],
              ["inputs", "Company inputs"],
              ["mapping", "Process assumptions"],
              ["software", "Software assumptions"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              disabled={mappingDirty && key !== tab}
              onClick={() => {
                setTab(key);
                setOriginal(false);
              }}
              className={tab === key ? "portal-primary" : "portal-secondary"}
            >
              {label}
            </button>
          ))}
        </nav>
        {saved.baseline && tab === "report" && (
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={original}
              onChange={(e) => setOriginal(e.target.checked)}
            />
            View original analyst version
          </label>
        )}
      </div>
      <ExampleDataNote input={shown.input} />
      {(dirty || mappingDirty) && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          {mappingDirty
            ? "Apply the process assumptions below before switching sections or saving."
            : "Unsaved changes — save before downloading the updated report."}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm text-emerald-700">
          {message}
        </p>
      )}
      {tab === "inputs" && (
        <CompanyInputEditor
          input={data.input}
          onChange={(input) => setData({ ...data, input })}
        />
      )}
      {tab === "mapping" && (
        <div onChange={() => setMappingDirty(true)}>
          <FteMappingStep
            assumptions={data.assumptions}
            parameters={data.parameters}
            totalFte={effectiveTotalFte(data.input)}
            onBack={() => {
              setMappingDirty(false);
              setTab("report");
            }}
            onNext={(assumptions, parameters) => {
              setData({ ...data, assumptions, parameters });
              setMappingDirty(false);
              setTab("report");
            }}
          />
        </div>
      )}
      {tab === "software" && (
        <SoftwareBusinessCase
          input={data.input}
          parameters={data.software}
          onChange={(software) => setData({ ...data, software })}
        />
      )}
      {tab === "report" && (
        <>
          <p className="text-sm text-slate-500">
            {original
              ? "Original analyst assessment at first sharing."
              : "Current assessment. Edit the inputs and assumptions to explore your business case."}
          </p>
          <ReportContent
            input={shown.input}
            result={result}
            aiEmployees={aiEmployees}
            logo={logo}
            software={shown.software}
          />
        </>
      )}
    </div>
  );
}
