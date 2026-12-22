"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation reloads the account-scoped workspace and honors unsaved-change prompts. */
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/AuthProvider";
import type {
  AssessmentData,
  AssessmentSummary,
  SavedAssessment,
  PortalUser,
} from "@/lib/portal/types";
import { DEFAULT_SOFTWARE } from "@/lib/software";
import { portalFetch } from "@/lib/portal/client";
import { useSearchParams } from "next/navigation";
import TenantWorkspace from "./tenancy/Workspace";
import ChooseWorkspace from "./tenancy/ChooseWorkspace";
import GlobalAdmin from "./tenancy/GlobalAdmin";
import { navigation } from "./tenancy/routing";
import PortalLogin from "./PortalLogin";
import AssessmentWizard from "./AssessmentWizard";
import { ModelDownload } from "./AccountManagement";
import AssessmentEditor from "./AssessmentEditor";
import ModelManagement from "./models/ModelManagement";
export default function AssessmentPortal() {
  const { session, loading } = useAuth();
  const params = useSearchParams();
  const { view, space } = navigation(session, params);
  const share = params.get("share");
  if (loading)
    return (
      <p className="p-10 text-sm text-slate-500">Loading your workspace…</p>
    );
  if (view === "choose") return <ChooseWorkspace />;
  if (
    session?.access?.ndiAdmin &&
    ["global", "global-roles", "accounts"].includes(view)
  )
    return <GlobalAdmin key={session.id + view} view={view} user={session} />;
  if (share) return <SharedWorkspace token={share} user={session} />;
  if (
    ["cases", "unavailable", "create", "roles", "clients", "tool"].includes(
      view,
    ) ||
    (space && view === "models")
  )
    return (
      <TenantWorkspace
        key={[
          session?.id,
          JSON.stringify(session?.access),
          params.get("workspace"),
          params.get("caseLink"),
          params.get("case"),
          view,
        ].join("|")}
      />
    );
  if (!session) return <PortalLogin />;
  return <Workspace key={session.id} user={session} />;
}
function SharedWorkspace({
  token,
  user,
}: {
  token: string;
  user: PortalUser | null;
}) {
  const [assessment, setAssessment] = useState<SavedAssessment | null>(null);
  const [draft, setDraft] = useState<AssessmentData | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void portalFetch<{ assessment: SavedAssessment }>(
      `/api/shared/${encodeURIComponent(token)}`,
    )
      .then(({ assessment }) => {
        if (!active) return;
        try {
          const key = `oia-client-draft:${token}`;
          const pending = JSON.parse(localStorage.getItem(key) || "null");
          if (
            pending &&
            pending.expires > Date.now() &&
            pending.id === assessment.id
          ) {
            setDraft(pending.data);
          } else localStorage.removeItem(key);
        } catch {
          /* Storage is optional; the in-page draft still works. */
        }
        setAssessment(assessment);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [token]);
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-7">
      {user && (
        <a className="mb-5 inline-block text-sm text-blue-700" href="/">
          Your assessments
        </a>
      )}
      {error ? (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      ) : assessment ? (
        <AssessmentEditor
          initial={assessment}
          initialDraft={draft}
          user={user}
          shareToken={token}
        />
      ) : (
        <p>Loading your assessment…</p>
      )}
    </main>
  );
}
function Workspace({
  user,
}: {
  user: NonNullable<ReturnType<typeof useAuth>["session"]>;
}) {
  const [view, setView] = useState("list");
  const [assessment, setAssessment] = useState<SavedAssessment | null>(null);
  const [items, setItems] = useState<AssessmentSummary[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    let active = true;
    const query = new URLSearchParams(window.location.search);
    const id = query.get("assessment");
    const next = query.get("view");
    async function load() {
      try {
        if (id) {
          const d = await portalFetch<{ assessment: SavedAssessment }>(
            `/api/assessments/${encodeURIComponent(id)}`,
          );
          if (active) {
            setAssessment(d.assessment);
            setView("assessment");
          }
        } else if (
          next === "models" ||
          (next === "new" && user.role === "analyst")
        ) {
          if (active) setView(next);
        } else {
          const d = await portalFetch<{ assessments: AssessmentSummary[] }>(
            "/api/assessments",
          );
          if (active) setItems(d.assessments);
        }
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        if (active) setBusy(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [user.role, user.access?.ndiAdmin]);
  async function create(data: AssessmentData) {
    setBusy(true);
    setError("");
    try {
      const d = await portalFetch<{ assessment: SavedAssessment }>(
        "/api/assessments",
        "POST",
        { data: { ...data, software: DEFAULT_SOFTWARE } },
      );
      setAssessment(d.assessment);
      setView("assessment");
      window.history.replaceState(null, "", `/?assessment=${d.assessment.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-7">
      {view === "models" && <ModelManagement />}
      {error && (
        <p
          role="alert"
          className="mb-5 rounded-lg bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}
      {busy && (
        <p role="status" className="mb-5 text-sm text-slate-500">
          Working…
        </p>
      )}
      {view === "new" && <AssessmentWizard onComplete={create} saving={busy} />}
      {view === "assessment" && assessment && (
        <AssessmentEditor
          key={assessment.id}
          initial={assessment}
          user={user}
        />
      )}
      {view === "list" && !busy && (
        <>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold tracking-widest text-blue-700">
                NDI TRANSFORMATION
              </p>
              <h1 className="mt-2 text-3xl font-semibold">
                {user.role === "analyst"
                  ? "Client assessments"
                  : "Your assessments"}
              </h1>
              <p className="mt-3 text-sm text-slate-500">
                {user.role === "analyst"
                  ? "Build a business case, add client branding and share it for review."
                  : "Review your business case, update the inputs and download your report."}
              </p>
            </div>
            {user.role === "analyst" && (
              <a
                className="portal-primary"
                href={
                  user.access?.ndiAdmin
                    ? "/?view=new&workspace=ndi"
                    : "/?view=new"
                }
              >
                + New assessment
              </a>
            )}
          </div>
          {user.role === "analyst" && (
            <div className="mt-6">
              <ModelDownload />
            </div>
          )}
          {!busy && items.length === 0 && (
            <div className="mt-8 rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">
              {user.role === "analyst"
                ? "Create your first client assessment to get started."
                : "Your analyst has not shared an assessment with this account yet."}
            </div>
          )}
          <div className="mt-7 grid gap-4 md:grid-cols-2">
            {items.map((item) => (
              <a
                key={item.id}
                href={`/?assessment=${item.id}`}
                className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-blue-600"
              >
                <div className="flex justify-between gap-3">
                  <h2 className="text-lg font-semibold">{item.companyName}</h2>
                  <span className="text-xs text-blue-700">
                    {item.status === "shared" ? "Shared" : "Draft"}
                  </span>
                </div>
                <p className="mt-3 text-sm text-slate-500">
                  {item.clientName || "No client assigned"}
                </p>
                <p className="mt-5 text-xs text-slate-400">
                  Version {item.version} ·{" "}
                  {new Date(item.updatedAt).toLocaleDateString()}
                </p>
                <span className="mt-4 block text-sm font-medium text-blue-700">
                  Open assessment →
                </span>
              </a>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
