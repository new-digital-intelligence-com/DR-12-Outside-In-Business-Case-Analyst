"use client";
import { useEffect, useState } from "react";
import { portalFetch } from "@/lib/portal/client";
import { ROLE_LABELS, type PortalUser, type Role } from "@/lib/portal/types";
export default function AccountManagement({
  currentUser,
}: {
  currentUser: PortalUser;
}) {
  const [users, setUsers] = useState<PortalUser[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("client");
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = () =>
    portalFetch<{ users: PortalUser[] }>("/api/users").then((d) =>
      setUsers(d.users),
    );
  useEffect(() => {
    void refresh().catch((e) => setError(e.message));
  }, []);
  async function action(method: string, body: unknown) {
    setBusy(true);
    setError("");
    setLink("");
    try {
      const data = await portalFetch<{ activationToken?: string }>(
        "/api/users",
        method,
        body,
      );
      if (data.activationToken)
        setLink(`${window.location.origin}/#activate=${data.activationToken}`);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Accounts &amp; roles</h1>
        <p className="mt-2 text-sm text-slate-500">
          NDI Workspace colleagues receive analyst access on first sign-in.
          Invite clients here, then assign their assessment.
        </p>
      </div>
      <form
        className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          await action("POST", { name, email, role });
        }}
      >
        <label className="portal-label">
          Name
          <input
            className="portal-input"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="portal-label">
          Email
          <input
            className="portal-input"
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="portal-label">
          Role
          <select
            className="portal-input"
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
          >
            <option value="client">Client</option>
            <option value="analyst">NDI Sales Analyst</option>
          </select>
        </label>
        <button disabled={busy} className="portal-primary self-end">
          Create account &amp; activation link
        </button>
      </form>
      {link && (
        <div className="rounded-xl bg-blue-50 p-4">
          <p className="text-sm font-medium">
            Activation link — valid for 7 days, usable once
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Share privately with the account holder. No email has been sent.
          </p>
          <input
            aria-label="Activation link"
            readOnly
            value={link}
            className="portal-input mt-3"
            onFocus={(e) => e.target.select()}
          />
          <button
            className="portal-secondary mt-2"
            onClick={() =>
              void navigator.clipboard
                .writeText(link)
                .catch(() => setError("Select and copy the link above."))
            }
          >
            Copy activation link
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="space-y-3">
        {users.map((u) => (
          <div
            key={u.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4"
          >
            <div>
              <p className="font-medium">
                {u.name}
                {!u.active && " · Disabled"}
              </p>
              <p className="text-xs text-slate-500">{u.email}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label={`Role for ${u.email}`}
                className="portal-input !w-auto"
                value={u.role}
                disabled={busy || u.id === currentUser.id}
                onChange={(e) =>
                  void action("PATCH", { id: u.id, role: e.target.value })
                }
              >
                <option value="client">{ROLE_LABELS.client}</option>
                <option value="analyst">{ROLE_LABELS.analyst}</option>
              </select>
              <button
                disabled={busy || !u.active}
                className="portal-secondary"
                onClick={() =>
                  void action("PATCH", { id: u.id, action: "invite" })
                }
              >
                New activation link
              </button>
              <button
                disabled={busy || u.id === currentUser.id}
                className="portal-secondary"
                onClick={() =>
                  void action("PATCH", { id: u.id, active: !u.active })
                }
              >
                {u.active ? "Disable" : "Enable"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
