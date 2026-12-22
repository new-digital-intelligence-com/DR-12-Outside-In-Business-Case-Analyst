"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- Workspace changes reset private data. */
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/AuthProvider";
import { portalFetch } from "@/lib/portal/client";
import { starter, type Dashboard } from "@/lib/tenancy/types";
import { samples, navigation } from "./routing";
import {
  CaseList,
  Organisations,
  Roles,
  type Run,
  type Result,
} from "./Management";
import { CaseEditor, ToolEditor } from "./Editors";
import ModelManagement from "../models/ModelManagement";
import ClientSignIn from "../ClientSignIn";
import GoogleSignInButton from "../GoogleSignInButton";

const sample: Dashboard = {
  workspace: samples[0],
  clients: [{ id: "sample-company", name: "Example Retail", active: true }],
  tool: starter(),
  revision: 1,
  current: null,
  members: [
    {
      client: "sample-company",
      email: "user@example.org",
      role: "client-user",
    },
  ],
  audit: [],
  cases: [
    {
      id: "sample-case",
      client: "sample-company",
      title: "Retail support savings",
      published: false,
      version: 1,
      updated: "2026-01-01",
    },
  ],
};
export default function Workspace() {
  const { session } = useAuth();
  const params = useSearchParams();
  const { space, view } = navigation(session, params);
  const requested = params.get("workspace");
  const selected =
      params.get("case") === "sample-case" && session
        ? ""
        : params.get("case") || "",
    link = params.get("caseLink") || "",
    initial = params.get("client") || "";
  const id = space?.id || "";
  const preview = !session;
  const [result, setResult] = useState<Dashboard | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const url =
    "/api/workspaces?" +
    new URLSearchParams({ workspace: id, case: selected, caseLink: link });
  useEffect(() => {
    if (preview || (!id && !link) || view === "unavailable") return;
    let active = true;
    void portalFetch<Dashboard>(url)
      .then((d) => {
        if (active) setResult(d);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [id, link, preview, url, view]);
  const d = preview
    ? {
        ...sample,
        current: selected
          ? { ...sample.cases[0], tool: starter(), revision: 1, token: null }
          : null,
      }
    : result;
  const run: Run = async (body, message, success) => {
    if (busy || preview) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await portalFetch<Result>("/api/workspaces", "POST", {
        workspace: id,
        ...body,
      });
      if (body.action !== "check") {
        const query =
          body.action === "createCase" && response.id
            ? "/api/workspaces?workspace=" + id + "&case=" + response.id
            : url;
        setResult(await portalFetch<Dashboard>(query));
      }
      success?.(response);
      setNotice(message);
    } catch (e) {
      setError((e as Error).message);
      window.scrollTo(0, 0);
    } finally {
      setBusy(false);
    }
  };
  if (preview && requested && requested !== "sample" && !link)
    return (
      <main className="tc mx-auto w-full max-w-lg p-5">
        <section className="tc-card">
          <h1>Sign in to your workspace</h1>
          <p className="mb-5">
            Use the address assigned by your administrator. NDI staff sign in
            with Google.
          </p>
          <ClientSignIn scoped returnTo={"/?" + params.toString()} />
        </section>
      </main>
    );
  if (link && preview)
    return (
      <main className="tc mx-auto w-full max-w-lg p-5">
        <section className="tc-card">
          <h1>Review a shared assessment</h1>
          <p className="mb-5">
            Use Google or an emailed sign-in link with the address your provider
            assigned to this client.
          </p>
          <ClientSignIn scoped returnTo={"/?caseLink=" + link} />
        </section>
      </main>
    );
  const manage = d?.workspace.manage;
  const blocked =
    view === "unavailable" ||
    (!id && !link) ||
    (d && view !== "cases" && !manage);
  return (
    <main className="tc @container mx-auto w-full min-w-0 max-w-7xl px-4 py-6 sm:px-7">
      <fieldset className="min-w-0 space-y-5" disabled={busy}>
        {preview && (
          <section className="tc-card print-hide flex flex-wrap items-center justify-between gap-3 !bg-blue-50">
            <div>
              <strong>Sample workspace</strong>
              <p>
                Explore example data. Sign in to manage clients and save
                changes.
              </p>
            </div>
            <GoogleSignInButton />
            <a href="/?view=login" className="portal-secondary">
              More sign-in options
            </a>
          </section>
        )}
        {link && session && (
          <a className="portal-secondary print-hide" href="/">
            Back to Business Case
          </a>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-4 !text-red-800">
            {error}
          </p>
        )}
        {notice && (
          <p
            role="status"
            className="print-hide rounded-lg bg-emerald-50 p-4 !text-emerald-900"
          >
            {notice}
          </p>
        )}
        {blocked ? (
          <section className="tc-card">
            <h1>Workspace unavailable</h1>
            <p>Choose an assigned workspace or contact your administrator.</p>
            <a className="portal-primary mt-4" href="/">
              Your assessments
            </a>
          </section>
        ) : !d ? (
          !error && <p role="status">Loading workspace…</p>
        ) : view === "models" && !preview ? (
          <ModelManagement dashboard={d} />
        ) : view === "models" ? (
          <section className="tc-card">
            <h1>Models</h1>
            <h2>Service savings</h2>
            <p>
              Sign in to create, upload and manage models in your workspace.
            </p>
          </section>
        ) : view === "clients" ? (
          <Organisations clients={d.clients} ws={d.workspace} run={run} />
        ) : view === "roles" ? (
          <Roles d={d} run={run} initial={initial} />
        ) : view === "tool" ? (
          <ToolEditor key={d.revision} d={d} run={run} />
        ) : view === "create" || d.current ? (
          <CaseEditor
            key={d.current ? d.current.id + "-" + d.current.version : "new"}
            d={d}
            run={run}
            initial={initial}
          />
        ) : (
          <CaseList d={d} />
        )}
      </fieldset>
    </main>
  );
}
