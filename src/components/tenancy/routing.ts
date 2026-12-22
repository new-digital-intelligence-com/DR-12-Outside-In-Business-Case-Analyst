import type { PortalUser } from "@/lib/portal/types";
import type { Workspace } from "@/lib/tenancy/types";
export const samples: Workspace[] = [
  { id: "sample", name: "Sample business", active: true, manage: true },
];
// This tab-local choice controls navigation only. The API always checks live grants.
const selectionKey = "oia-workspace";
export function selectWorkspace(user: PortalUser | null, id: string) {
  try {
    if (user && id) sessionStorage.setItem(selectionKey, user.id + "/" + id);
    else sessionStorage.removeItem(selectionKey);
  } catch {
    /* Storage is optional for single-workspace accounts. */
  }
}
function selectedWorkspace(user: PortalUser | null) {
  if (!user || typeof window === "undefined") return "";
  try {
    const key = sessionStorage.getItem(selectionKey);
    return key?.startsWith(user.id + "/") ? key.slice(user.id.length + 1) : "";
  } catch {
    return "";
  }
}

type Query = { get: (name: string) => string | null };
const globalViews = ["global", "partners", "global-roles", "accounts"];
const localViews = ["cases", "clients", "models", "tool", "create", "roles"];
export function requestedWorkspace(params: Query) {
  const view = params.get("view");
  if (params.get("share") || params.get("assessment")) return "ndi";
  if (params.get("caseLink")) return params.get("workspace") || "";
  if (globalViews.includes(view || "")) return "global";
  return (
    params.get("workspace") ||
    (["legacy", "new", "models"].includes(view || "") ? "ndi" : "")
  );
}

export function navigation(
  user: PortalUser | null,
  params: Query,
  choice = selectedWorkspace(user),
) {
  const spaces = user ? user.access?.workspaces || [] : samples;
  const active = spaces.filter((w) => w.active);
  const admin = !!user?.access?.ndiAdmin;
  const needsChoice = admin || active.length > 1;
  const current = requestedWorkspace(params);
  const requested = params.get("view") || "";
  const result = (view: string, space?: Workspace, standalone = false) => ({
    spaces,
    active,
    space,
    view,
    standalone,
    needsChoice,
  });
  // Client links have a standalone reader. Administrators select the
  // owning workspace first, including when previewing a link in a new tab.
  if (params.get("share") || params.get("caseLink")) {
    if (
      admin &&
      (!current || current !== choice || !active.some((w) => w.id === current))
    )
      return result("choose", undefined, true);
    return result(
      params.get("share") ? "shared" : "cases",
      admin ? active.find((w) => w.id === current) : undefined,
      true,
    );
  }
  if (!user)
    return result(
      requested === "login" || params.get("assessment")
        ? "login"
        : localViews.includes(requested)
          ? requested
          : "cases",
      samples[0],
    );
  if (
    current === "global" &&
    globalViews.includes(requested) &&
    admin &&
    choice
  )
    return result(
      requested === "partners" ? "global" : requested,
      undefined,
      true,
    );
  if (
    needsChoice &&
    (!current || current !== choice || !active.some((w) => w.id === current))
  )
    return result("choose", undefined, true);
  if (!spaces.length) {
    // Older NDI accounts can still open their personal assessments and models.
    return result(
      params.get("assessment")
        ? "legacy"
        : ["new", "models"].includes(requested)
          ? requested
          : "legacy",
    );
  }
  const space =
    current && current !== "sample"
      ? active.find((w) => w.id === current)
      : active[0];
  if (!space) return result("unavailable", undefined, true);
  if (
    space.id === "ndi" &&
    space.manage &&
    (params.get("assessment") || ["legacy", "new"].includes(requested))
  )
    return result(params.get("assessment") ? "legacy" : requested, space);
  if (requested === "models" && !space.manage)
    return result("unavailable", space);
  return result(localViews.includes(requested) ? requested : "cases", space);
}
export const route = (workspace: string, view = "cases", extra = "") =>
  "/?view=" + view + "&workspace=" + encodeURIComponent(workspace) + extra;
