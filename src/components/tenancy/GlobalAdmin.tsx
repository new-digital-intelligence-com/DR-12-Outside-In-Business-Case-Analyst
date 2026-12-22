"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation clears protected state. */
import { useEffect, useState } from "react";
import type { PortalUser } from "@/lib/portal/types";
import { portalFetch } from "@/lib/portal/client";
import type { Dashboard } from "@/lib/tenancy/types";
import AccountManagement from "../AccountManagement";
import { Organisations, Roles, type Run, type Result } from "./Management";

type Directory = Pick<Dashboard, "members" | "audit">;
const tabs = [
  ["global", "Workspaces"],
  ["global-roles", "Global roles"],
  ["accounts", "Accounts"],
];
const rolesUrl = "/api/workspaces?global=roles";

export default function GlobalAdmin({
  user,
  view,
}: {
  user: PortalUser;
  view: string;
}) {
  const [data, setData] = useState<Directory | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const spaces = user.access?.workspaces || [];
  const ndi = spaces.find((w) => w.id === "ndi");
  useEffect(() => {
    if (view !== "global-roles") return;
    let active = true;
    void portalFetch<Directory>(rolesUrl)
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [view]);
  if (!user.access?.ndiAdmin || !ndi) return null;
  const run: Run = async (body, message, success) => {
    if (busy) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const result = await portalFetch<Result>("/api/workspaces", "POST", {
        workspace: "ndi",
        ...body,
      });
      if (view === "global-roles")
        setData(await portalFetch<Directory>(rolesUrl));
      success?.(result);
      setNotice(message);
    } catch (e) {
      setError((e as Error).message);
      window.scrollTo(0, 0);
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="tc @container mx-auto w-full max-w-5xl space-y-6 px-5 py-7">
      <a
        className="inline-flex min-h-11 items-center font-semibold text-[#005f9d]"
        href="/"
      >
        ← Choose a workspace
      </a>
      <nav
        className="flex flex-wrap gap-2 border-b border-slate-200 pb-4"
        aria-label="Global administration"
      >
        {tabs.map(([id, title]) => (
          <a
            key={id}
            href={"/?view=" + id}
            aria-current={id === view ? "page" : undefined}
            className={id === view ? "portal-primary" : "portal-secondary"}
          >
            {title}
          </a>
        ))}
      </nav>
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-4 !text-red-800">
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-lg bg-emerald-50 p-4 !text-emerald-900"
        >
          {notice}
        </p>
      )}
      <fieldset disabled={busy} className="min-w-0 space-y-5">
        {view === "accounts" ? (
          <AccountManagement currentUser={user} />
        ) : view === "global" ? (
          <Organisations spaces={spaces} ws={ndi} run={run} />
        ) : data ? (
          <Roles
            global
            d={{
              ...data,
              workspace: { ...ndi, name: "All workspaces" },
              clients: [],
            }}
            initial=""
            run={run}
          />
        ) : (
          !error && <p role="status">Loading global roles…</p>
        )}
      </fieldset>
    </main>
  );
}
