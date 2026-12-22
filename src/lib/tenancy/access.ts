import { database } from "../portal/db";
import type { PortalUser } from "../portal/types";
import type { Access } from "./types";

// The original AI editor supports unassigned legacy client accounts and
// people explicitly assigned to a direct NDI client. Use for both listing
// and validating a new assignment, with the users table aliased as u.
export const ndiClientCondition = `u.role='client' AND (
  NOT EXISTS(SELECT 1 FROM workspace_roles r WHERE r.email=u.email)
  OR EXISTS(SELECT 1 FROM workspace_roles r JOIN organisations c
    ON c.id=r.client AND c.workspace=r.workspace
    WHERE r.email=u.email AND r.workspace='ndi' AND r.role='client-user' AND c.active=1)
)`;

export function ownerEmail() {
  return process.env.NDI_ADMIN_EMAIL?.trim().toLowerCase() || "";
}
export function admin(user: PortalUser) {
  if (user.role !== "analyst" || !user.active || !ownerEmail()) return false;
  return !!database()
    .prepare(
      `SELECT 1 FROM users u WHERE id=? AND active=1 AND role='analyst'
 AND google_sub IS NOT NULL AND email=? AND (email=? OR EXISTS(
 SELECT 1 FROM workspace_roles r WHERE r.email=u.email AND role='ndi-admin'))`,
    )
    .get(user.id, user.email, ownerEmail());
}
export function access(user: PortalUser): Access {
  const ndiAdmin = admin(user);
  const rows = database()
    .prepare(
      `SELECT w.id,w.name,w.active,
 (? OR EXISTS(SELECT 1 FROM workspace_roles r WHERE r.workspace=w.id AND r.email=? AND role='client-admin')) AS manage
 FROM workspaces w WHERE ? OR (w.active AND EXISTS(
 SELECT 1 FROM workspace_roles r LEFT JOIN organisations c ON c.id=r.client AND c.workspace=r.workspace
 WHERE r.workspace=w.id AND r.email=? AND (role='client-admin' OR (role='client-user' AND c.active))))
 ORDER BY w.id='ndi' DESC,w.name`,
    )
    .all(+ndiAdmin, user.email, +ndiAdmin, user.email);
  return {
    ndiAdmin,
    workspaces: rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      active: !!r.active,
      manage: !!r.manage,
    })),
  };
}
export function withAccess(user: PortalUser | null) {
  return user ? { ...user, access: access(user) } : null;
}
export function audit(
  workspace: string,
  actor: PortalUser,
  action: string,
  target: string,
) {
  database()
    .prepare(
      "INSERT INTO workspace_audit(workspace,actor,action,target,at) VALUES (?,?,?,?,?)",
    )
    .run(workspace, actor.email, action, target, new Date().toISOString());
}
