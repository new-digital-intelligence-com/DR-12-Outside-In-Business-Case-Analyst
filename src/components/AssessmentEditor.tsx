"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation honors the unsaved-change prompt. */
/* eslint-disable @next/next/no-img-element -- Client uploads are validated inline image data. */
import { useEffect, useMemo, useRef, useState } from "react";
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
import ReportContent from "./ReportContent";
import SoftwareBusinessCase from "./SoftwareBusinessCase";
import ClientSignIn from "./ClientSignIn";
import AssessmentModel from "./models/AssessmentModel";
import { modelError } from "@/lib/models/definition";

export default function AssessmentEditor({
  initial,
  user,
  shareToken,
  initialDraft,
}: {
  initial: SavedAssessment;
  user: PortalUser | null;
  shareToken?: string;
  initialDraft?: AssessmentData | null;
}) {
  const analyst = user?.role === "analyst" && !shareToken;
  const [loginOpen, setLoginOpen] = useState(false);
  const [saved, setSaved] = useState(initial);
  const [data, setData] = useState<AssessmentData>({
    ...(initialDraft || initial.data),
    software: (initialDraft || initial.data).software || DEFAULT_SOFTWARE,
  });
  const [tab, setTab] = useState<"report" | "inputs" | "mapping" | "software" | "model">(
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
  const [clientUrl, setClientUrl] = useState("");
  const clientLinkInput = useRef<HTMLInputElement>(null);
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
  const invalidModel = !!data.customModel && !!modelError(data.customModel.definition);
  const result = useMemo(
    () => computeAssessment(shown.input, shown.assumptions, shown.parameters),
    [shown],
  );
  useEffect(() => {
    if (analyst)
      void portalFetch<{ users: PortalUser[] }>("/api/users?workspace=ndi")
        .then((d) =>
          setClients(d.users.filter((u) => u.role === "client" && u.active)),
        )
        .catch((e) => setError(e.message));
    void portalFetch<AiEmployeeLinks>("/api/ai-employee-links")
      .then(setAiEmployees)
      .catch(() => undefined);
  }, [analyst]);
  useEffect(() => {
    let active = true;
    if (saved.status === "shared") {
      if (shareToken) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- Resolve the canonical client URL against the browser origin after hydration.
        setClientUrl(`${window.location.origin}/?share=${encodeURIComponent(shareToken)}`);
      } else {
        void portalFetch<{ path: string | null }>(`/api/assessments/${saved.id}/share`)
          .then(({ path }) => {
            if (active && path) setClientUrl(`${window.location.origin}${path}`);
          })
          .catch((e) => { if (active) setError(e.message); });
      }
    }
    return () => { active = false; };
  }, [shareToken, saved.id, saved.status, saved.version]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if ((dirty || mappingDirty) && !loginOpen) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, mappingDirty, loginOpen]);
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
  async function save(publish = false): Promise<SavedAssessment | undefined> {
    if (invalidModel) return;
    if (shareToken && !user) {
      try {
        localStorage.setItem(
          `oia-client-draft:${shareToken}`,
          JSON.stringify({
            id: saved.id,
            data,
            expires: Date.now() + 30 * 60_000,
          }),
        );
      } catch {
        /* Continue with the in-page draft. */
      }
    }
    if (!user) {
      setLoginOpen(true);
      return;
    }
    setLoginOpen(false);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const endpoint = shareToken
        ? `/api/shared/${shareToken}`
        : `/api/assessments/${saved.id}`;
      const current = shareToken
        ? (await portalFetch<{ assessment: SavedAssessment }>(endpoint))
            .assessment
        : saved;
      if (current.version !== saved.version)
        throw new Error(
          "Your analyst published a newer version. Reload the assessment before saving your settings.",
        );
      if ((current.settingsVersion || 0) !== (saved.settingsVersion || 0))
        throw new Error(
          "This account has newer saved settings. Reload this link to review them before saving. Your pending edits will be restored in this browser.",
        );
      const response = await portalFetch<{ assessment: SavedAssessment }>(
        endpoint,
        "PATCH",
        {
          version: saved.version,
          settingsVersion: current.settingsVersion || 0,
          data,
          ...(analyst ? { clientId: clientId || null, logo, status: publish ? "shared" : status } : {}),
        },
      );
      setSaved(response.assessment);
      setStatus(response.assessment.status);
      if (response.assessment.status === "draft") setClientUrl("");
      setData({
        ...response.assessment.data,
        software: response.assessment.data.software || DEFAULT_SOFTWARE,
      });
      if (shareToken) {
        try {
          localStorage.removeItem(`oia-client-draft:${shareToken}`);
        } catch {}
      }
      setMessage(
        analyst
          ? "Changes saved. The report now uses this version."
          : "Your settings are saved to your account. The analyst’s original assessment is preserved.",
      );
      return response.assessment;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function download(format: "pdf" | "xlsx") {
    setBusy(true);
    setError("");
    try {
      await downloadAssessment(saved.id, original, shareToken, data, format);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function copyClientLink(url: string) {
    setError("");
    setMessage("");
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Client link copied. Clients can review, edit and download without signing in.");
    } catch {
      clientLinkInput.current?.focus();
      clientLinkInput.current?.select();
      setMessage("Client link ready. Select and copy the URL above to share it.");
    }
  }
  async function clientLink() {
    // Sharing a draft is an explicit action; preserve the first shared version.
    if (saved.status === "draft") {
      const published = await save(true);
      if (!published) return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const link = await portalFetch<{ path: string }>(
        `/api/assessments/${saved.id}/share`, "POST",
      );
      const url = `${window.location.origin}${link.path}`;
      setClientUrl(url);
      await copyClientLink(url);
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
              {analyst ? "Client assessment" : "Your assessment"} ·{" "}
              {saved.status}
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
        <div className="flex max-w-full flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {analyst && (!clientUrl || saved.status === "draft") && (
            <button
              className="portal-secondary"
              disabled={busy || mappingDirty || invalidModel || (saved.status === "shared" && dirty)}
              onClick={() => void clientLink()}
              title={saved.status === "draft" ? "Save and share this assessment with anyone who has the link" : "Get the external client assessment link"}
            >
              {saved.status === "draft" ? "Create client link" : "Get client link"}
            </button>
          )}
          <button
            className="portal-secondary"
            disabled={busy || (!shareToken && dirty) || mappingDirty || invalidModel}
            onClick={() => void download("pdf")}
          >
            {busy
              ? "Working…"
              : original
                ? "Download original PDF"
                : "Download PDF"}
          </button>
          <button
            className="portal-secondary"
            disabled={busy || (!shareToken && dirty) || mappingDirty || invalidModel}
            onClick={() => void download("xlsx")}
          >
            {original ? "Download original Excel" : "Download Excel"}
          </button>
          <button
            className="portal-primary"
            disabled={
              busy || (!shareToken && !dirty) || mappingDirty || original || invalidModel
            }
            onClick={() => void save()}
          >
            {analyst ? "Save changes" : "Save settings"}
          </button>
        </div>
        {clientUrl && saved.status === "shared" && (
          <div className="space-y-1">
            <label htmlFor="client-assessment-link" className="text-xs font-semibold text-slate-600">External client assessment link</label>
            <div className="flex flex-wrap items-center gap-2">
              <input ref={clientLinkInput} id="client-assessment-link" className="portal-input min-w-0 flex-1 basis-full text-xs sm:basis-0" readOnly value={clientUrl} onFocus={(e) => e.target.select()} />
              <button type="button" className="portal-secondary shrink-0 whitespace-nowrap" disabled={busy} onClick={() => void copyClientLink(clientUrl)}>
                Copy link
              </button>
              <a className="portal-secondary" href={clientUrl} target="_blank" rel="noopener noreferrer">Open</a>
            </div>
            <p className="text-xs text-slate-500">
              Anyone with this link can review and download. {analyst
                ? "Sign-in is only needed to save settings."
                : "Your personal saved settings remain linked to your account."}
            </p>
          </div>
        )}
        {analyst && saved.status === "draft" && (
          <p className="max-w-lg text-xs text-slate-500">Create client link saves and shares this draft for access without login.</p>
        )}
        </div>
      </div>
      {shareToken && (
        <p className="text-sm text-slate-600">
          Review the assessment, change any inputs and download your report.
          Sign in only when you want to save your settings to your account.
        </p>
      )}
      {loginOpen && (
        <section
          role="dialog"
          aria-modal="true"
          aria-label="Sign in to save settings"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-center justify-between gap-4">
              <h2 className="text-xl font-semibold">Save your settings</h2>
              <button
                className="portal-secondary"
                onClick={() => setLoginOpen(false)}
              >
                Close
              </button>
            </div>
            {user ? (
              <div className="space-y-4">
                <p>Signed in as {user.name}. Your changes are ready to save.</p>
                <button className="portal-primary" onClick={() => void save()}>
                  Save settings
                </button>
              </div>
            ) : (
              <ClientSignIn
                returnTo={
                  shareToken
                    ? `/?share=${shareToken}`
                    : `/?assessment=${saved.id}`
                }
              />
            )}
          </div>
        </section>
      )}
      {analyst && (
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
                <option value="">
                  Optional — clients can create their own account
                </option>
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
                  Shared — anyone with the client link can review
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
            {user?.access?.ndiAdmin && <a className="portal-secondary" href="/?view=accounts">
              Global administration · Accounts
            </a>}
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Save changes to apply access and branding. The first shared version
            is preserved as the original analyst assessment. Returning to Draft
            revokes the client link.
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
              ["model", "Custom model"],
            ] as const
          ).map(([key, label]) => key === "model" && !user && !data.customModel ? null : (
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
      {(dirty || mappingDirty) && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          {invalidModel
            ? "Check the values in Custom model before saving or exporting."
            : mappingDirty
            ? "Apply the process assumptions below before switching sections or saving."
            : shareToken
              ? "Your changes are shown in the report. Save settings to keep them in your account."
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
      {tab === "model" && (
        <AssessmentModel model={data.customModel} authenticated={!!user} analyst={analyst}
          onChange={(customModel) => setData({ ...data, customModel })} />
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
            customModel={shown.customModel}
          />
        </>
      )}
    </div>
  );
}
