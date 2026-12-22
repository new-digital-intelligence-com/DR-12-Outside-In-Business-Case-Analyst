import type { PortalUser } from "@/lib/portal/types";
import type { Workspace } from "@/lib/tenancy/types";
export const samples: Workspace[] = [
  { id: "sample", name: "Sample business", active: true, manage: true },
];
export function navigation(
  user: PortalUser | null,
  params: URLSearchParams | { get: (name: string) => string | null },
) {
  const spaces = user ? user.access?.workspaces || [] : samples;
  const active = spaces.filter((w) => w.active);
  const current = params.get("workspace");
  const space =
    current && user && current !== "sample"
      ? active.find((w) => w.id === current)
      : active[0];
  const view = params.get("caseLink")
    ? "cases"
    : params.get("assessment") || params.get("share")
      ? "legacy"
      : (user && params.get("view") === "login" ? null : params.get("view")) ||
        (space ? "cases" : "legacy");
  return { spaces, active, space, view };
}
export const route = (workspace: string, view = "cases", extra = "") =>
  "/?view=" + view + "&workspace=" + encodeURIComponent(workspace) + extra;
