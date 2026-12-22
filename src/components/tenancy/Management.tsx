"use client";
import { useState } from "react";
import { route, selectWorkspace } from "./routing";
import { useAuth } from "@/lib/AuthProvider";
import type {
  Customer,
  Dashboard,
  Membership,
  Workspace,
  Tool,
} from "@/lib/tenancy/types";
export type Result = { id?: string; tool?: Tool };
export type Run = (
  body: Record<string, unknown>,
  message: string,
  success?: (response: Result) => void,
) => Promise<void>;
export function Heading({
  label,
  title,
  detail,
  children,
}: {
  label: string;
  title: string;
  detail: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 flex-1 basis-64">
        <div className="tc-kicker">{label}</div>
        <h1>{title}</h1>
        <p className="max-w-2xl">{detail}</p>
      </div>
      {children}
    </div>
  );
}
export function Organisations({
  clients,
  spaces,
  ws,
  run,
}: {
  clients?: Customer[];
  spaces?: Workspace[];
  ws: Workspace;
  run: Run;
}) {
  const { session } = useAuth();
  const [filter, setFilter] = useState("");
  const [name, setName] = useState("");
  const [editing, setEditing] = useState("");
  const [rename, setRename] = useState("");
  const [active, setActive] = useState(true);
  const type = spaces ? "workspace" : "client";
  const rows = (spaces || clients || []).filter((r) =>
    r.name.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  return (
    <>
      <Heading
        title={spaces ? "Workspaces" : "Clients"}
        label={spaces ? "Global administration" : ws.name}
        detail={
          spaces
            ? "Create a workspace for each NDI client. Open Workspace administration to assign administrators and client users."
            : "Create an end client, assign users and prepare their assessments."
        }
      />
      <form
        className="tc-card flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            { action: spaces ? "createWorkspace" : "createClient", name },
            "Client created.",
            () => {
              setName("");
              setFilter("");
              if (spaces) window.location.reload();
            },
          );
        }}
      >
        <label className="portal-label min-w-0 flex-1 basis-48">
          New {type} name
          <input
            className="portal-input"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <button className="portal-primary" disabled={!session || !name.trim()}>
          Create {type}
        </button>
      </form>
      <label className="portal-label">
        Search {type}s
        <input
          className="portal-input max-w-md"
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </label>
      {rows.length === 0 && (
        <p>
          No {type}s {filter ? "match your search." : "yet."}
        </p>
      )}
      {rows.map((row) => (
        <section className="tc-card" key={row.id}>
          {editing === row.id ? (
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (
                  row.active &&
                  !active &&
                  !confirm(
                    "Suspend " +
                      row.name +
                      "? This blocks access and withdraws its shared links. Re-enabling requires new links.",
                  )
                )
                  return;
                void run(
                  {
                    action: spaces ? "workspace" : "client",
                    ...(spaces ? { workspace: row.id } : { client: row.id }),
                    name: rename,
                    active,
                  },
                  "Changes saved.",
                  () => {
                    setEditing("");
                    if (spaces) window.location.reload();
                  },
                );
              }}
            >
              <label className="portal-label min-w-0 flex-1 basis-44">
                Name
                <input
                  required
                  className="portal-input"
                  maxLength={100}
                  value={rename}
                  onChange={(e) => setRename(e.target.value)}
                />
              </label>
              <label className="portal-label">
                Status
                <select
                  className="portal-input"
                  value={active ? "active" : "suspended"}
                  onChange={(e) => setActive(e.target.value === "active")}
                >
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                </select>
              </label>
              <button disabled={!session} className="portal-primary">
                Save
              </button>
              <button
                type="button"
                className="portal-secondary"
                onClick={() => setEditing("")}
              >
                Cancel
              </button>
            </form>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2>{row.name}</h2>
                <p>
                  {row.active ? "Active" : "Suspended"} ·{" "}
                  {spaces
                    ? row.id === "ndi"
                      ? "NDI"
                      : "NDI client"
                    : "End client"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {(!spaces || row.id !== "ndi") && (
                  <button
                    className="portal-secondary"
                    onClick={() => {
                      setEditing(row.id);
                      setRename(row.name);
                      setActive(row.active);
                    }}
                  >
                    {spaces ? "Edit workspace" : "Manage"}
                  </button>
                )}
                {row.active && (
                  <>
                    <a
                      className="portal-secondary"
                      onClick={() => {
                        if (spaces) selectWorkspace(session, row.id);
                      }}
                      href={route(
                        spaces ? row.id : ws.id,
                        "roles",
                        spaces ? "" : "&client=" + row.id,
                      )}
                    >
                      {spaces ? "Workspace administration" : "Assign users"}
                    </a>
                    {spaces ? (
                      <a
                        className="portal-primary"
                        href={route(row.id)}
                        onClick={() => selectWorkspace(session, row.id)}
                      >
                        Open workspace →
                      </a>
                    ) : (
                      <a
                        className="portal-secondary"
                        href={route(ws.id, "create", "&client=" + row.id)}
                      >
                        New assessment
                      </a>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </section>
      ))}
    </>
  );
}
const labels = {
  "ndi-admin": "NDI Admin",
  "client-admin": "NDI Client Admin",
  "client-user": "Client User",
};
export function Roles({
  d,
  run,
  initial,
  global = false,
}: {
  global?: boolean;
  d: Pick<Dashboard, "workspace" | "members" | "audit" | "clients">;
  run: Run;
  initial: string;
}) {
  const { session } = useAuth();
  const ndi = !session || session.access?.ndiAdmin;
  const ws = d.workspace;
  const [client, setClient] = useState(
    d.clients.find((c) => c.id === initial && c.active)?.id ||
      (!ndi ? d.clients.find((c) => c.active)?.id || "" : ""),
  );
  const [email, setEmail] = useState("");
  const role: Membership["role"] = client
    ? "client-user"
    : global
      ? "ndi-admin"
      : "client-admin";
  const scope = (id: string) =>
    id ? d.clients.find((c) => c.id === id)?.name : ws.name;
  const effect =
    role === "ndi-admin"
      ? "manage NDI, all NDI clients, tools, users and assessments"
      : role === "client-admin"
        ? "manage the tool, clients, users and assessments for " + ws.name
        : "view all shared assessments for " + scope(client);
  return (
    <>
      <Heading
        label={global ? "Global administration" : ws.name}
        title={global ? "Global roles" : "Workspace administration"}
        detail={
          global
            ? "NDI Admins have access to every workspace. Choose an active NDI analyst who has signed in with Google."
            : "Manage roles for " +
              ws.name +
              ". Client Users can view shared assessments for their assigned client."
        }
      />
      {!global && (
        <nav aria-label="Workspace settings" className="flex flex-wrap gap-2">
          <a className="portal-secondary" href={route(ws.id, "clients")}>
            Manage clients
          </a>
          <a className="portal-secondary" href={route(ws.id, "models")}>
            Manage models
          </a>
          <a className="portal-secondary" href={route(ws.id, "tool")}>
            Configure tool
          </a>
        </nav>
      )}
      {!ndi && !d.clients.some((c) => c.active) ? (
        <a className="portal-primary" href={route(ws.id, "clients")}>
          Create a client first
        </a>
      ) : (
        <form
          className="tc-card space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (confirm("Allow " + email + " to " + effect + "?"))
              void run(
                {
                  action: "grant",
                  email: email.trim().toLowerCase(),
                  client,
                  role,
                },
                "Access assigned. No invitation was sent.",
                () => setEmail(""),
              );
          }}
        >
          <div className="tc-fields">
            <label className="portal-label">
              Role and organisation
              <select
                className="portal-input"
                value={client}
                onChange={(e) => setClient(e.target.value)}
              >
                {ndi && (
                  <option value="">
                    {global ? "NDI Admin" : "NDI Client Admin"} · {ws.name}
                  </option>
                )}
                {d.clients
                  .filter((c) => c.active)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      Client User · {c.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="portal-label">
              Email address
              <input
                required
                type="email"
                autoComplete="off"
                maxLength={254}
                className="portal-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
          </div>
          <p className="rounded-lg bg-blue-50 p-3">
            {email || "This person"} will be able to {effect}.
          </p>
          <button
            className="portal-primary"
            disabled={!session || !email.trim()}
          >
            Assign role
          </button>
        </form>
      )}
      <section className="tc-card">
        <div className="tc-kicker">Settings · Roles</div>
        <h2>Assigned roles</h2>
        {global && (
          <p className="mt-2">
            The primary NDI Admin is protected by the service configuration.
          </p>
        )}
        {d.members.length === 0 && (
          <p className="mt-3">No additional roles assigned.</p>
        )}
        {d.members.map((m) => (
          <div
            key={m.email + m.client}
            className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3"
          >
            <div>
              <strong>{m.email}</strong>
              <p>
                {labels[m.role]} · {scope(m.client)}
              </p>
            </div>
            {m.protected ? (
              <strong>Primary admin</strong>
            ) : (
              (m.role === "client-user" || ndi) && (
                <button
                  disabled={
                    !session ||
                    (m.email === session.email && m.role === "ndi-admin")
                  }
                  className="portal-secondary"
                  onClick={() => {
                    if (
                      confirm(
                        "Revoke " +
                          labels[m.role] +
                          " for " +
                          m.email +
                          " at " +
                          scope(m.client) +
                          "? Their other assignments stay in place.",
                      )
                    )
                      void run({ action: "revoke", ...m }, "Role revoked.");
                  }}
                >
                  Revoke
                </button>
              )
            )}
          </div>
        ))}
      </section>
      <details className="tc-card">
        <summary>Recent activity</summary>
        {d.audit.map((entry, i) => (
          <div key={i} className="mt-3 border-t border-slate-200 pt-3">
            <strong>{entry.action}</strong> · {entry.target}
            <p>
              {new Date(entry.at).toLocaleString()} · {entry.actor}
            </p>
          </div>
        ))}
      </details>
    </>
  );
}
export function CaseList({ d }: { d: Dashboard }) {
  const ws = d.workspace;
  const [filter, setFilter] = useState("");
  const client = (id: string) => d.clients.find((c) => c.id === id)?.name;
  const items = d.cases.filter((c) =>
    (c.title + " " + client(c.client))
      .toLowerCase()
      .includes(filter.trim().toLowerCase()),
  );
  return (
    <>
      <Heading
        label={ws.name}
        title="Assessments"
        detail={
          ws.manage
            ? "Save a draft for a client, then share it with their assigned users."
            : "Open an assessment your provider has shared with your organisation."
        }
      >
        {ws.manage && (
          <a href={route(ws.id, "create")} className="portal-primary">
            + New assessment
          </a>
        )}
      </Heading>
      {ws.manage && (
        <div className="grid gap-3 @2xl:grid-cols-2">
          <a href={route(ws.id, "tool")} className="tc-card">
            <div className="tc-kicker">Business case tool · v{d.revision}</div>
            <h2>
              {d.tool?.kind === "field-service"
                ? "Field service business case"
                : d.tool?.data.name}{" "}
              →
            </h2>
            <p>Review the tool and set default parameters</p>
          </a>
          <a href={route(ws.id, "clients")} className="tc-card">
            <div className="tc-kicker">Client directory</div>
            <h2>
              {d.clients.filter((c) => c.active).length} active{" "}
              {d.clients.filter((c) => c.active).length === 1
                ? "client"
                : "clients"}{" "}
              →
            </h2>
            <p>Create a client or manage access</p>
          </a>
        </div>
      )}
      {d.cases.length > 0 && (
        <label className="portal-label">
          Search assessments
          <input
            type="search"
            className="portal-input max-w-md"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </label>
      )}
      {items.length === 0 && (
        <section className="tc-card py-10">
          <h2>{filter ? "No matching assessments" : "No assessments yet"}</h2>
          <p>
            {ws.manage
              ? "Choose New assessment to start from this workspace’s tool."
              : "Your shared assessments will appear here."}
          </p>
        </section>
      )}
      {items.map((c) => (
        <a
          key={c.id}
          className="tc-card flex flex-wrap items-center justify-between gap-4"
          href={route(ws.id, "cases", "&case=" + c.id)}
        >
          <div className="min-w-0">
            <h2>{c.title}</h2>
            <p>
              {client(c.client)} · Version {c.version} ·{" "}
              {new Date(c.updated).toLocaleDateString()}
            </p>
          </div>
          <strong className="text-blue-700">
            {c.published ? "Shared" : "Draft"} →
          </strong>
        </a>
      ))}
    </>
  );
}
