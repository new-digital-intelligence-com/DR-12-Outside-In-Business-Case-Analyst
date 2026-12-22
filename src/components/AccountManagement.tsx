"use client";
import { useEffect, useState } from "react";
import { downloadBusinessCaseModel, portalFetch } from "@/lib/portal/client";
import { ROLE_LABELS, type PortalUser, type Role } from "@/lib/portal/types";

export function ModelDownload() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setPending(true);
    setError("");
    try {
      await downloadBusinessCaseModel();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      aria-labelledby="model-title"
      className="rounded-xl border border-slate-200 bg-blue-50 p-5"
    >
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 id="model-title" className="font-semibold text-blue-700">
            Business case model
          </h2>
          <p className="mt-1 text-sm text-slate-700" id="model-description">
            Start with blank company inputs, editable benchmarks and Excel
            formulas for both process and software transformation. No client
            data is included.
          </p>
        </div>
        <button
          type="button"
          className="portal-primary min-h-11 shrink-0 gap-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700"
          aria-describedby="model-description"
          disabled={pending}
          onClick={download}
        >
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />
          </svg>
          <span aria-live="polite">
            {pending ? "Preparing model…" : "Download model (Excel)"}
          </span>
        </button>
      </div>
      {error && (
        <p className="mt-3 text-sm text-red-800" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

export default function AccountManagement({
  currentUser,
}: {
  currentUser: PortalUser;
}) {
  const [users, setUsers] = useState<PortalUser[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("client");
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
    try {
      await portalFetch("/api/users", method, body);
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
        <h1 className="text-2xl font-semibold">Accounts</h1>
        <p className="mt-2 text-sm text-slate-500">
          Use Settings → Roles in the selected workspace for NDI Admin, NDI
          Client Admin and Client User assignments. The account settings here
          apply across the service. Analyst access covers the original AI
          assessments. Clients register when they save settings using Google,
          Microsoft or an emailed sign-in link. You can also create a client
          account here in advance.
        </p>
      </div>
      {currentUser.role === "analyst" && <ModelDownload />}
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
          AI assessment access
          <select
            className="portal-input"
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
          >
            <option value="client">Client User</option>
            <option value="analyst">NDI Sales Analyst</option>
          </select>
        </label>
        <button disabled={busy} className="portal-primary self-end">
          Create account
        </button>
      </form>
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
