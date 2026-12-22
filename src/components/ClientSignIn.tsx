"use client";
import { useEffect, useRef, useState } from "react";
import type { PublicClientApplication } from "@azure/msal-browser";
import { useAuth } from "@/lib/AuthProvider";
import { portalFetch } from "@/lib/portal/client";
import GoogleSignInButton from "./GoogleSignInButton";

export default function ClientSignIn({
  returnTo = "/",
  scoped = false,
}: {
  returnTo?: string;
  scoped?: boolean;
}) {
  const { signIn, microsoftClientId } = useAuth();
  const msal = useRef<PublicClientApplication | null>(null);
  const [nonce, setNonce] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (scoped || !microsoftClientId) return;
    let active = true;
    void (async () => {
      const { PublicClientApplication } = await import("@azure/msal-browser");
      const instance = new PublicClientApplication({
        auth: {
          clientId: microsoftClientId,
          authority: "https://login.microsoftonline.com/common",
          redirectUri: `${window.location.origin}/auth/microsoft`,
        },
        cache: { cacheLocation: "sessionStorage" },
      });
      await instance.initialize();
      const challenge = await portalFetch<{ nonce: string }>(
        "/api/auth/microsoft",
        "POST",
      );
      if (active) {
        msal.current = instance;
        setNonce(challenge.nonce);
      }
    })().catch(() => {
      if (active)
        setError(
          "Microsoft sign-in could not be prepared. You can use Google or email.",
        );
    });
    return () => {
      active = false;
    };
  }, [microsoftClientId, scoped]);
  return (
    <div className="space-y-5">
      {!scoped && (
        <p className="text-sm text-slate-600">
          Sign in or create a client account to save your own settings.
        </p>
      )}
      <GoogleSignInButton />
      {!scoped && (
        <>
          <button
            className="portal-secondary w-full"
            disabled={busy || !nonce || !microsoftClientId}
            onClick={async () => {
              if (!msal.current) return;
              setBusy(true);
              setError("");
              try {
                const result = await msal.current.loginPopup({
                  scopes: ["openid", "profile", "email"],
                  nonce,
                  prompt: "select_account",
                });
                await signIn({
                  action: "microsoft",
                  credential: result.idToken,
                });
              } catch {
                setError(
                  "Microsoft sign-in was not completed. Please try again or use email.",
                );
                try {
                  const challenge = await portalFetch<{ nonce: string }>(
                    "/api/auth/microsoft",
                    "POST",
                  );
                  setNonce(challenge.nonce);
                } catch {
                  setNonce("");
                }
              } finally {
                setBusy(false);
              }
            }}
          >
            Continue with Microsoft
          </button>
          {!microsoftClientId && (
            <p className="text-xs text-slate-500">
              Microsoft sign-in is being configured.
            </p>
          )}
        </>
      )}
      <form
        className="space-y-3 border-t border-slate-200 pt-5"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          setSent(false);
          try {
            await portalFetch("/api/auth", "POST", {
              action: "email-link",
              email,
              returnTo,
            });
            setSent(true);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="portal-label">
          Or use your email address
          <input
            className="portal-input"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            maxLength={254}
          />
        </label>
        <button className="portal-primary w-full" disabled={busy}>
          {busy ? "Please wait…" : "Email me a sign-in link"}
        </button>
        <p className="text-xs text-slate-500">
          No password needed. The link creates your account if you are new.
        </p>
      </form>
      {sent && (
        <p role="status" className="text-sm text-emerald-700">
          Check your inbox for a sign-in link. It expires in 15 minutes. Open it
          in this browser to continue with your changes.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
