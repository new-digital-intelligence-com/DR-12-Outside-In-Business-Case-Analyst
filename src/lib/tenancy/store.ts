import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { database, transaction } from "../portal/db";
import { PortalError, findUser, isNdiEmail } from "../portal/security";
import type { PortalUser } from "../portal/types";
import { access, admin, audit, ownerEmail } from "./access";
import { checked, checkedCase, checkUpload } from "./tools";
import {
  starter,
  toolName,
  type Dashboard,
  type Membership,
  type Case,
  type Tool,
} from "./types";

const name = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[^\p{Cc}]+$/u);
const id = z.string().min(1).max(60);
const email = z
  .email()
  .max(254)
  .toLowerCase()
  .refine((e) => !e.endsWith("@identity.invalid"));
const version = z.int().positive();
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("createWorkspace"), name }),
  z.object({ action: z.literal("workspace"), name, active: z.boolean() }),
  z.object({ action: z.literal("createClient"), name }),
  z.object({
    action: z.literal("client"),
    client: id,
    name,
    active: z.boolean(),
  }),
  z.object({
    action: z.enum(["grant", "revoke"]),
    client: id.or(z.literal("")),
    email,
    role: z.enum(["ndi-admin", "client-admin", "client-user"]),
  }),
  z.object({ action: z.literal("check"), raw: z.string().min(1).max(600000) }),
  z.object({ action: z.literal("tool"), tool: z.unknown(), revision: version }),
  z.object({
    action: z.literal("createCase"),
    title: name,
    client: id,
    revision: version,
    tool: z.unknown(),
  }),
  z.object({
    action: z.literal("saveCase"),
    title: name,
    id,
    version,
    tool: z.unknown(),
    updateShared: z.boolean().optional(),
  }),
  z.object({ action: z.enum(["publish", "withdraw"]), id, version }),
  z.object({
    action: z.literal("email"),
    id,
    version,
    email,
    confirmed: z.literal(true),
    token: z.string().length(43),
  }),
]);
function denied(): never {
  throw new PortalError(
    403,
    "You do not have access to this workspace or action.",
  );
}
function absent(): never {
  throw new PortalError(
    404,
    "This assessment is unavailable. Check your account or ask the sender for a new link.",
  );
}
function conflict(): never {
  throw new PortalError(
    409,
    "The saved version has changed. Reload before continuing.",
  );
}
function scope(user: PortalUser, workspace: string) {
  const ws = access(user).workspaces.find((w) => w.id === workspace);
  if (!ws) denied();
  return ws;
}
function clientRow(workspace: string, client: string) {
  const row = database()
    .prepare("SELECT * FROM organisations WHERE id=? AND workspace=?")
    .get(client, workspace);
  if (!row) denied();
  return row;
}
function workspaceRow(workspace: string) {
  return database()
    .prepare("SELECT * FROM workspaces WHERE id=?")
    .get(workspace)!;
}
function caseRow(workspace: string, id: string) {
  const row = database()
    .prepare("SELECT * FROM workspace_cases WHERE id=? AND workspace=?")
    .get(id, workspace);
  if (!row) absent();
  return row;
}

const globalActions =
  "(action IN ('grant ndi-admin','revoke ndi-admin','Created analyst','Created client account') OR action LIKE 'Account %' OR (action='Created client' AND workspace='ndi' AND target LIKE '%@%'))";
export function globalRoles(user: PortalUser) {
  if (!admin(user)) denied();
  const db = database();
  const members = db
    .prepare(
      "SELECT email,client,role FROM workspace_roles WHERE role='ndi-admin' ORDER BY email",
    )
    .all() as unknown as Membership[];
  members.unshift({
    email: ownerEmail(),
    client: "",
    role: "ndi-admin",
    protected: true,
  });
  const history = db
    .prepare(
      `SELECT actor,action,target,at FROM workspace_audit WHERE workspace='ndi' AND ${globalActions} ORDER BY id DESC LIMIT 25`,
    )
    .all();
  return { members, audit: history };
}

export function resolveSharedWorkspace(user: PortalUser, link: string) {
  if (!admin(user)) denied();
  const match = database()
    .prepare(
      "SELECT c.workspace FROM workspace_cases c JOIN workspaces w ON w.id=c.workspace AND w.active=1 WHERE c.token=?",
    )
    .get(link);
  if (!match) absent();
  return { workspace: String(match.workspace) };
}

export function dashboard(
  user: PortalUser,
  workspace: string,
  selected = "",
  link = "",
): Dashboard {
  const db = database();
  if (link) {
    const found = db
      .prepare("SELECT workspace,id FROM workspace_cases WHERE token=?")
      .get(link);
    if (!found || (workspace && workspace !== found.workspace)) absent();
    workspace = String(found.workspace);
    selected = String(found.id);
  }
  const ws = scope(user, workspace);
  if (!ws.active) denied();
  const manage = ws.manage && !link;
  const row = workspaceRow(workspace);
  const clients = db
    .prepare(
      `SELECT id,name,active FROM organisations c WHERE workspace=? AND
 (? OR (active AND EXISTS(SELECT 1 FROM workspace_roles r WHERE r.email=? AND r.workspace=c.workspace AND r.client=c.id AND r.role='client-user')))
 ORDER BY name`,
    )
    .all(workspace, +ws.manage, user.email)
    .map((c) => ({
      id: String(c.id),
      name: String(c.name),
      active: !!c.active,
    }));
  const allowed = new Set(
    clients.filter((c) => manage || c.active).map((c) => c.id),
  );
  const cases = db
    .prepare(
      `SELECT id,client,title,version,updated,token IS NOT NULL AS published
 FROM workspace_cases WHERE workspace=? AND (? OR token IS NOT NULL) ORDER BY updated DESC`,
    )
    .all(workspace, +manage)
    .filter(
      (c) => allowed.has(String(c.client)) && (!link || c.id === selected),
    )
    .map((c) => ({
      id: String(c.id),
      client: String(c.client),
      title: String(c.title),
      version: Number(c.version),
      updated: String(c.updated),
      published: !!c.published,
    }));
  let current: Case | null = null;
  if (selected) {
    const summary = cases.find((c) => c.id === selected);
    if (!summary) absent();
    const item = caseRow(workspace, selected);
    current = {
      ...summary,
      tool: JSON.parse(String(item.tool)),
      revision: Number(item.revision),
      token: manage && item.token ? String(item.token) : null,
    };
  }
  const members = manage
    ? (db
        .prepare(
          "SELECT email,client,role FROM workspace_roles WHERE workspace=? AND role!='ndi-admin' ORDER BY role,email",
        )
        .all(workspace) as unknown as Membership[])
    : [];
  const history = manage
    ? (db
        .prepare(
          `SELECT actor,action,target,at FROM workspace_audit WHERE workspace=? AND NOT ${globalActions} ORDER BY id DESC LIMIT 25`,
        )
        .all(workspace) as unknown as Dashboard["audit"])
    : [];
  return {
    workspace: { ...ws, manage },
    clients: link ? clients.filter((c) => c.id === current?.client) : clients,
    cases,
    members,
    tool: manage ? JSON.parse(String(row.tool)) : null,
    revision: manage ? Number(row.revision) : 0,
    current,
    audit: history,
  };
}

function checkName(workspace: string, name: string, client?: string) {
  const db = database();
  const existing =
    client === undefined
      ? db
          .prepare("SELECT 1 FROM workspaces WHERE name=? AND id!=?")
          .get(name, workspace)
      : db
          .prepare(
            "SELECT 1 FROM organisations WHERE name=? AND workspace=? AND id!=?",
          )
          .get(name, workspace, client);
  if (existing) throw new PortalError(409, "That name is already in use.");
}
export function change(user: PortalUser, workspace: string, input: unknown) {
  const parsed = command.safeParse(input);
  if (!parsed.success)
    throw new PortalError(
      400,
      "Check the name, email address and required fields.",
    );
  const cmd = parsed.data;
  return transaction(() => {
    const ws = scope(user, workspace);
    if (!ws.manage) denied();
    const db = database();
    const now = new Date().toISOString();
    if (cmd.action === "createWorkspace") {
      if (!admin(user)) denied();
      checkName("", cmd.name);
      const id = randomUUID();
      db.prepare("INSERT INTO workspaces(id,name,tool) VALUES (?,?,?)").run(
        id,
        cmd.name,
        JSON.stringify(starter()),
      );
      audit(id, user, "Created NDI client", cmd.name);
      return { id };
    }
    if (cmd.action === "workspace") {
      if (!admin(user) || workspace === "ndi") denied();
      checkName(workspace, cmd.name);
      db.prepare("UPDATE workspaces SET name=?,active=? WHERE id=?").run(
        cmd.name,
        +cmd.active,
        workspace,
      );
      if (!cmd.active)
        db.prepare(
          "UPDATE workspace_cases SET token=NULL, version=version+1 WHERE workspace=? AND token IS NOT NULL",
        ).run(workspace);
      audit(
        workspace,
        user,
        cmd.active ? "Updated NDI client" : "Suspended NDI client",
        ws.name + " → " + cmd.name,
      );
      return {};
    }
    if (!ws.active) denied();
    switch (cmd.action) {
      case "createClient": {
        checkName(workspace, cmd.name, "");
        const id = randomUUID();
        db.prepare(
          "INSERT INTO organisations(id,workspace,name) VALUES (?,?,?)",
        ).run(id, workspace, cmd.name);
        audit(workspace, user, "Created client", cmd.name);
        return { id };
      }
      case "client": {
        const c = clientRow(workspace, cmd.client);
        checkName(workspace, cmd.name, cmd.client);
        db.prepare(
          "UPDATE organisations SET name=?,active=? WHERE workspace=? AND id=?",
        ).run(cmd.name, +cmd.active, workspace, cmd.client);
        if (!cmd.active)
          db.prepare(
            "UPDATE workspace_cases SET token=NULL,version=version+1 WHERE workspace=? AND client=? AND token IS NOT NULL",
          ).run(workspace, cmd.client);
        audit(
          workspace,
          user,
          cmd.active ? "Updated client" : "Suspended client",
          c.name + " → " + cmd.name,
        );
        return {};
      }
      case "grant":
      case "revoke": {
        const client = cmd.client ? clientRow(workspace, cmd.client) : null;
        if (
          client
            ? cmd.role !== "client-user"
            : !admin(user) ||
              (cmd.role !== "client-admin" &&
                !(cmd.role === "ndi-admin" && workspace === "ndi"))
        )
          denied();
        if (cmd.role === "ndi-admin") {
          const account = findUser(cmd.email);
          if (cmd.email === ownerEmail() || cmd.email === user.email) denied();
          if (
            cmd.action === "grant" &&
            (!account?.active ||
              !account.google_sub ||
              account.role !== "analyst" ||
              !isNdiEmail(cmd.email))
          )
            throw new PortalError(
              400,
              "Choose an active NDI analyst who has signed in with Google.",
            );
        }
        if (cmd.action === "grant") {
          if (client && !client.active) denied();
          const result = db
            .prepare(
              "INSERT OR IGNORE INTO workspace_roles(workspace,email,client,role) VALUES(?,?,?,?)",
            )
            .run(workspace, cmd.email, cmd.client, cmd.role);
          if (!result.changes)
            throw new PortalError(409, "This role is already assigned.");
        } else {
          const result = db
            .prepare(
              "DELETE FROM workspace_roles WHERE workspace=? AND email=? AND client=? AND role=?",
            )
            .run(workspace, cmd.email, cmd.client, cmd.role);
          if (!result.changes) conflict();
        }
        audit(
          workspace,
          user,
          cmd.action + " " + cmd.role,
          cmd.email + " · " + (client?.name ?? ws.name),
        );
        return {};
      }
      case "check":
        return { tool: checkUpload(cmd.raw, workspace) };
      case "tool": {
        const tool = checked(cmd.tool, workspace);
        const result = db
          .prepare(
            "UPDATE workspaces SET tool=?,revision=revision+1 WHERE id=? AND revision=?",
          )
          .run(JSON.stringify(tool), workspace, cmd.revision);
        if (!result.changes) conflict();
        audit(
          workspace,
          user,
          "Approved tool v" + (cmd.revision + 1),
          toolName(tool),
        );
        return {};
      }
      case "createCase": {
        const c = clientRow(workspace, cmd.client);
        if (!c.active) denied();
        const row = workspaceRow(workspace);
        if (row.revision !== cmd.revision) conflict();
        const tool = checkedCase(
          cmd.tool,
          JSON.parse(String(row.tool)),
          workspace,
          String(c.name),
        );
        const id = randomUUID();
        db.prepare(
          "INSERT INTO workspace_cases(id,workspace,client,title,version,revision,tool,updated) VALUES(?,?,?,?,1,?,?,?)",
        ).run(
          id,
          workspace,
          cmd.client,
          cmd.title,
          cmd.revision,
          JSON.stringify(tool),
          now,
        );
        audit(
          workspace,
          user,
          "Created assessment",
          cmd.title + " · " + c.name,
        );
        return { id };
      }
      default: {
        const row = caseRow(workspace, cmd.id);
        if (row.version !== cmd.version) conflict();
        const c = clientRow(workspace, String(row.client));
        if (!c.active && cmd.action !== "withdraw") denied();
        if (cmd.action === "email") {
          if (
            !row.token ||
            row.token !== cmd.token ||
            !db
              .prepare(
                "SELECT 1 FROM workspace_roles WHERE workspace=? AND email=? AND client=? AND role='client-user'",
              )
              .get(workspace, cmd.email, row.client) ||
            findUser(cmd.email)?.active === 0
          )
            denied();
          audit(
            workspace,
            user,
            "Requested assessment email",
            row.title + " · " + cmd.email,
          );
          return {
            delivery: {
              title: String(row.title),
              token: cmd.token,
              to: cmd.email,
            },
          };
        }
        if (cmd.action === "saveCase") {
          if (row.token && !cmd.updateShared)
            throw new PortalError(
              409,
              "Confirm updating the shared assessment first.",
            );
          const tool = checkedCase(
            cmd.tool,
            JSON.parse(String(row.tool)) as Tool,
            workspace,
            String(c.name),
          );
          db.prepare(
            "UPDATE workspace_cases SET title=?,tool=?,version=version+1,updated=? WHERE workspace=? AND id=?",
          ).run(cmd.title, JSON.stringify(tool), now, workspace, cmd.id);
          audit(
            workspace,
            user,
            "Saved assessment v" + (cmd.version + 1),
            cmd.title,
          );
        } else {
          if (
            cmd.action === "publish" &&
            !db
              .prepare(
                "SELECT 1 FROM workspace_roles WHERE workspace=? AND client=? AND role='client-user'",
              )
              .get(workspace, row.client)
          )
            throw new PortalError(
              400,
              "Assign a Client User in Settings → Roles before sharing.",
            );
          const token =
            cmd.action === "publish"
              ? row.token || randomBytes(32).toString("base64url")
              : null;
          db.prepare(
            "UPDATE workspace_cases SET token=?,version=version+1,updated=? WHERE workspace=? AND id=?",
          ).run(token, now, workspace, cmd.id);
          audit(
            workspace,
            user,
            token ? "Shared assessment" : "Withdrew assessment",
            String(row.title),
          );
        }
        return { id: cmd.id };
      }
    }
  });
}
