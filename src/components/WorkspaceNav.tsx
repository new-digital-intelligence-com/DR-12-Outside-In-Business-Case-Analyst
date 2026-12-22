"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- A full page change preserves existing unsaved-change prompts. */
import { useAuth } from "@/lib/AuthProvider";
import { navigation, route } from "./tenancy/routing";
import { useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

const icons = {
  settings:
    "M4 6h7 M15 6h5 M4 12h3 M11 12h9 M4 18h10 M18 18h2 M11 4v4h4V4z M7 10v4h4v-4z M14 16v4h4v-4z",
  switch: "M3 8h18l-5-5 M21 16H3l5 5",
  list: "M4 4h16v16H4z M8 9h8 M8 13h8 M8 17h4",
  add: "M12 5v14 M5 12h14",
  models: "m3 7 9-4 9 4-9 4z M3 12l9 4 9-4 M3 17l9 4 9-4",
  accounts:
    "M15 20v-2a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 4a3 3 0 0 1 0 6 M18 14a5 5 0 0 1 3 5",
  menu: "M3 6h18 M3 12h18 M3 18h18",
  close: "M5 5l14 14 M19 5 5 19",
  panel: "M3 4h18v16H3z M9 4v16",
  upload: "M12 16V3 M7 8l5-5 5 5 M4 15v5h16v-5",
};
export function NavIcon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-[19px] w-[19px] shrink-0"
      aria-hidden="true"
    >
      <path d={icons[name]} />
    </svg>
  );
}

function Contents({
  analyst,
  compact,
  collapse,
  close,
}: {
  analyst: boolean;
  compact: boolean;
  collapse?: () => void;
  close?: () => void;
}) {
  const params = useSearchParams();
  const { session } = useAuth();
  const { space, needsChoice, view } = navigation(session, params);
  const admin = session?.access?.ndiAdmin;
  const ndi = !space || (space.id === "ndi" && space.manage);
  const ndiLink = (v: string) => (space ? route("ndi", v) : "/?view=" + v);
  function link(
    label: string,
    icon: keyof typeof icons,
    href: string,
    active: boolean,
  ) {
    return (
      <a
        href={href}
        title={label}
        aria-current={active ? "page" : undefined}
        className={
          "flex items-center gap-3 rounded-lg px-3 py-3 text-[13px] font-medium transition " +
          (active
            ? "bg-blue-50 text-blue-700"
            : "text-slate-600 hover:bg-slate-100 hover:text-blue-700")
        }
      >
        <NavIcon name={icon} />
        <span className={compact ? "sr-only" : ""}>{label}</span>
      </a>
    );
  }
  const heading = compact
    ? "sr-only"
    : "px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500";
  return (
    <nav
      aria-label="Workspace"
      className="flex h-full flex-col overflow-y-auto bg-white px-3 pb-5"
    >
      <div className="flex min-h-[73px] items-center justify-between gap-1 border-b border-slate-100 px-1">
        {!compact && (
          <a href="/" className="pl-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/ndi-logo.png"
              alt="New Digital Intelligence"
              width={1111}
              height={620}
              className="h-12 w-auto"
            />
          </a>
        )}
        <button
          className="cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-slate-100"
          aria-label={
            close
              ? "Close navigation"
              : compact
                ? "Expand navigation"
                : "Collapse navigation"
          }
          onClick={close || collapse}
        >
          <NavIcon name={close ? "close" : "panel"} />
        </button>
      </div>
      {space && (
        <div className="mt-5 space-y-1">
          {!compact && (
            <div className="px-3 pb-3">
              <p className="tc-kicker">Workspace</p>
              <p className="font-semibold text-[#002a6c] [overflow-wrap:anywhere]">
                {space.name}
              </p>
            </div>
          )}
          {needsChoice && link("Switch workspace", "switch", "/", false)}
          {link("Assessments", "list", route(space.id), view === "cases")}
          {space.manage && (
            <>
              {link(
                "New assessment",
                "add",
                route(space.id, "create"),
                view === "create",
              )}
              {link(
                "Clients",
                "accounts",
                route(space.id, "clients"),
                view === "clients",
              )}
              {link(
                "Models",
                "models",
                route(space.id, "models"),
                view === "models",
              )}
              {link(
                "Business case tool",
                "settings",
                route(space.id, "tool"),
                view === "tool",
              )}
            </>
          )}
        </div>
      )}
      {ndi && (
        <div className="mt-5 space-y-1 border-t border-slate-100 pt-4">
          <p className={heading}>NDI transformation</p>
          {link(
            space ? "AI assessments" : "Assessments",
            "list",
            ndiLink("legacy"),
            view === "legacy",
          )}
          {analyst &&
            link("New AI assessment", "add", ndiLink("new"), view === "new")}
          {!space &&
            link(
              "Model management",
              "models",
              ndiLink("models"),
              view === "models",
            )}
        </div>
      )}
      {(admin || space?.manage) && (
        <div className="mt-auto pt-6">
          <div className="border-t border-slate-200 pt-4">
            <p className={heading}>Administration</p>
            {space?.manage &&
              link(
                "Workspace administration",
                "settings",
                route(space.id, "roles"),
                view === "roles",
              )}
            {admin &&
              link("Global administration", "accounts", "/?view=global", false)}
          </div>
        </div>
      )}
    </nav>
  );
}

export function WorkspaceNav({ analyst }: { analyst: boolean }) {
  const [compact, setCompact] = useState(false);
  return (
    <aside
      className={
        "print-hide sticky top-0 hidden h-dvh shrink-0 self-start border-r border-slate-200 min-[1120px]:block " +
        (compact ? "w-[68px]" : "w-[244px]")
      }
    >
      <Contents
        analyst={analyst}
        compact={compact}
        collapse={() => setCompact(!compact)}
      />
    </aside>
  );
}
export function MobileNav({ analyst }: { analyst: boolean }) {
  const drawer = useRef<HTMLDialogElement>(null);
  return (
    <div className="min-[1120px]:hidden">
      <button
        className="grid h-10 w-10 cursor-pointer place-items-center rounded-lg border border-slate-200"
        aria-label="Open navigation"
        onClick={() => drawer.current?.showModal()}
      >
        <NavIcon name="menu" />
      </button>
      <dialog
        ref={drawer}
        aria-label="Navigation"
        onClick={(e) => {
          if (e.target === drawer.current) drawer.current.close();
        }}
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-dvh w-[280px] bg-white backdrop:bg-slate-900/40"
      >
        <Contents
          analyst={analyst}
          compact={false}
          close={() => drawer.current?.close()}
        />
      </dialog>
    </div>
  );
}
