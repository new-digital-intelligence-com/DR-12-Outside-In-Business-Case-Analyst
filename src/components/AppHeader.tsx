"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation clears protected state and honors unsaved-change prompts. */
import { useState } from "react";
import { useAuth } from "@/lib/AuthProvider";
import { ROLE_LABELS } from "@/lib/portal/types";
import { AssistantToggle } from "./AssistantSidebar";
import { MobileNav } from "./WorkspaceNav";
import { usePathname, useSearchParams } from "next/navigation";
import { navigation } from "./tenancy/routing";
export default function AppHeader() {
  const home = usePathname() === "/";
  const { session, loading, signOut } = useAuth();
  const { space, standalone } = navigation(session, useSearchParams());
  const withNav = home && !loading && !standalone;
  const [error, setError] = useState("");
  return (
    <header className="print-hide border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-3">
        <div className="flex items-center gap-3">
          {withNav && <MobileNav analyst={session?.role === "analyst"} />}
          <a href="/" className="flex items-center gap-3">
            {
              // eslint-disable-next-line @next/next/no-img-element -- Local brand asset with known dimensions.
              <img
                src="/brand/ndi-logo.png"
                alt="New Digital Intelligence"
                width={1111}
                height={620}
                className={
                  "h-12 w-auto " + (withNav ? "min-[1120px]:hidden" : "")
                }
              />
            }
            {session && withNav && (
              <span className="hidden h-12 min-[1120px]:block" />
            )}
            <span className="text-sm font-semibold text-slate-800">
              Business Case{" "}
              {withNav && session && space && (
                <span className="ml-1 text-slate-600 [overflow-wrap:anywhere]">
                  · {space.name}
                </span>
              )}
            </span>
          </a>
        </div>
        {session ? (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="rounded-full bg-blue-50 px-3 py-1 text-blue-700">
              {session.access?.ndiAdmin
                ? "NDI Admin"
                : space?.manage
                  ? "NDI Client Admin"
                  : ROLE_LABELS[session.role]}
            </span>
            <span className="hidden max-w-48 truncate sm:block">
              {session.name}
            </span>
            <AssistantToggle />
            <button
              className="rounded border border-slate-200 px-3 py-2"
              onClick={() => void signOut().catch((e) => setError(e.message))}
            >
              Sign out
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            {home && <AssistantToggle />}
            <a href="/?view=login" className="portal-primary">
              Sign in
            </a>
          </div>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </header>
  );
}
