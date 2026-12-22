"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { portalFetch } from "@/lib/portal/client";
import { useAuth } from "@/lib/AuthProvider";
import {
  navigation,
  requestedWorkspace,
  route,
  selectWorkspace,
} from "./routing";
import { NavIcon } from "../WorkspaceNav";
import { NscLogo } from "./NscLogo";

export default function ChooseWorkspace() {
  const { session } = useAuth();
  const params = useSearchParams();
  const { active } = navigation(session, params);
  const token = params.get("caseLink");
  const [linked, setLinked] = useState<string | null>(null);
  const target = token ? linked : requestedWorkspace(params);
  const [filter, setFilter] = useState("");
  useEffect(() => {
    selectWorkspace(null, "");
    if (!token) return;
    let active = true;
    void portalFetch<{ workspace: string }>(
      "/api/workspaces?resolveLink=" + encodeURIComponent(token),
    )
      .then((result) => {
        if (active) setLinked(result.workspace);
      })
      .catch(() => {
        if (active) setLinked("");
      });
    return () => {
      active = false;
    };
  }, [token]);
  const rows = active.filter((w) =>
    w.name.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  function destination(id: string) {
    if (token && target === id)
      return (
        "/?caseLink=" +
        encodeURIComponent(token) +
        "&workspace=" +
        encodeURIComponent(id)
      );
    if (target === id && id !== "global") {
      const query = new URLSearchParams(params.toString());
      query.set("workspace", id);
      return "/?" + query.toString();
    }
    return route(id);
  }
  return (
    <main className="tc @container mx-auto w-full max-w-4xl px-5 py-10 sm:px-9 sm:py-20">
      <div className="tc-kicker">Business Case</div>
      <h1>Choose a workspace</h1>
      <p>
        {session?.access?.ndiAdmin
          ? "Each workspace has its own assessments, models and clients."
          : "Select the organisation you want to work with."}
      </p>
      {token && (
        <p className="mt-4 font-medium" role="status">
          {linked === null
            ? "Finding the shared assessment…"
            : linked
              ? "Choose " +
                active.find((w) => w.id === target)?.name +
                " to review the shared assessment."
              : "This link is unavailable. Ask the sender for a new one."}
        </p>
      )}
      {active.length > 6 && (
        <label className="portal-label mt-6">
          Find a workspace
          <input
            className="portal-input"
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </label>
      )}
      <div className="mt-7 grid gap-4 @lg:grid-cols-2">
        {rows.map((w) => (
          <a
            key={w.id}
            className="tc-card group flex flex-col gap-6 transition hover:shadow-md"
            href={destination(w.id)}
            onClick={() => selectWorkspace(session, w.id)}
          >
            <div className="flex h-14 items-center" aria-hidden="true">
              {w.id === "ndi" ? (
                // eslint-disable-next-line @next/next/no-img-element -- Local brand asset.
                <img
                  src="/brand/ndi-logo.png"
                  alt=""
                  className="h-full w-auto"
                />
              ) : w.id === "nsc-global" ? (
                <NscLogo />
              ) : (
                <span className="grid h-12 w-12 place-items-center rounded-xl bg-sky-50 text-lg font-bold text-[#002a6c]">
                  {w.name.slice(0, 2).toUpperCase()}
                </span>
              )}
            </div>
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="!text-xl">{w.name}</h2>
                <p>
                  {target === w.id && (token || params.get("share"))
                    ? "Review shared assessment"
                    : target === w.id && params.get("view") !== "cases"
                      ? "Continue to requested page"
                      : "Open workspace"}
                </p>
              </div>
              <span
                aria-hidden="true"
                className="grid size-10 shrink-0 place-items-center rounded-full bg-blue-50 text-xl text-[#002a6c] group-hover:bg-[#002a6c] group-hover:text-white"
              >
                →
              </span>
            </div>
          </a>
        ))}
        {!rows.length && <p>No matching workspaces.</p>}
      </div>
      {session?.access?.ndiAdmin && (
        <a
          className="mt-8 flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-100 p-5 hover:border-[#1190cb]"
          href={
            target === "global" &&
            ["accounts", "global-roles"].includes(params.get("view") || "")
              ? "/?view=" + params.get("view")
              : "/?view=global"
          }
          onClick={() => selectWorkspace(session, "global")}
        >
          <NavIcon name="settings" />
          <div className="min-w-0 flex-1">
            <h2>Global administration</h2>
            <p>Manage workspaces, NDI Admins and accounts.</p>
          </div>
          <span className="text-xl" aria-hidden="true">
            →
          </span>
        </a>
      )}
    </main>
  );
}
