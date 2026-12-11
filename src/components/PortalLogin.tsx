"use client";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/AuthProvider";
import GoogleSignInButton from "./GoogleSignInButton";
export default function PortalLogin() {
  const { signIn } = useAuth();
  const [activation, setActivation] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // The fragment is browser-only; consume it after hydration and remove it from the address bar.
  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get(
      "activate",
    );
    if (value) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Read the browser-only activation fragment after hydration.
      setActivation(value);
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
    }
  }, []);
  return (
    <main className="mx-auto w-full max-w-md px-5 py-14">
      <p className="text-sm font-semibold text-blue-700">NDI / BUSINESS CASE</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">
        {activation
          ? "Activate your account"
          : "Your transformation starts here"}
      </h1>
      <p className="mt-4 text-sm leading-6 text-slate-600">
        {activation
          ? "Set a password to review your assessment, adjust inputs and download your report."
          : "Analysts prepare the business case. Clients review their assessment and explore the impact of their own inputs."}
      </p>
      <div className="mt-7 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        {!activation && (
          <>
            <GoogleSignInButton />
            <p className="my-5 text-xs text-slate-500">
              Or use your invited account
            </p>
          </>
        )}
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setError("");
            if (activation && password !== repeat) {
              setError("The passwords do not match.");
              return;
            }
            setBusy(true);
            try {
              await signIn(
                activation
                  ? { action: "activate", token: activation, password }
                  : { action: "password", email, password },
              );
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {!activation && (
            <label className="portal-label">
              Email address
              <input
                required
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="portal-input"
              />
            </label>
          )}
          <label className="portal-label">
            {activation ? "New password (at least 12 characters)" : "Password"}
            <input
              required
              type="password"
              minLength={activation ? 12 : undefined}
              maxLength={128}
              autoComplete={activation ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="portal-input"
            />
          </label>
          {activation && (
            <label className="portal-label">
              Confirm password
              <input
                required
                type="password"
                autoComplete="new-password"
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
                className="portal-input"
              />
            </label>
          )}
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <button disabled={busy} className="portal-primary w-full">
            {busy ? "Signing in…" : activation ? "Activate account" : "Sign in"}
          </button>
        </form>
      </div>
      <p className="mt-5 text-xs leading-5 text-slate-500">
        NDI colleagues can sign in with their NDI Google Workspace account.
        Clients need an invitation from their analyst. For a new activation link
        or password reset, contact your analyst.
      </p>
    </main>
  );
}
