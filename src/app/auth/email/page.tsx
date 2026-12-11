"use client";
import { useEffect, useState } from "react";
import { portalFetch } from "@/lib/portal/client";
export default function EmailSignIn() {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const value =
      new URLSearchParams(window.location.hash.slice(1)).get("token") || "";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Consume the browser-only email token after hydration.
    setToken(value);
    window.history.replaceState(null, "", "/auth/email");
  }, []);
  return (
    <main className="mx-auto max-w-md space-y-5 px-6 py-16">
      <h1 className="text-3xl font-semibold">Save your assessment settings</h1>
      <p>
        Confirm sign-in to continue. If you are new, this creates your client
        account.
      </p>
      <button
        className="portal-primary"
        disabled={busy || !token}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const result = await portalFetch<{ returnTo: string }>(
              "/api/auth",
              "POST",
              { action: "email-complete", token },
            );
            window.location.assign(result.returnTo);
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
      >
        {busy ? "Signing in…" : "Sign in and continue"}
      </button>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {!token && (
        <p>
          Open the complete sign-in link from your email, or request a new one
          from your assessment.
        </p>
      )}
    </main>
  );
}
