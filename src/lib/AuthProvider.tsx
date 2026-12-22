"use client";
import { selectWorkspace } from "@/components/tenancy/routing";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type { PortalUser } from "./portal/types";
interface AuthContextValue {
  session: PortalUser | null;
  loading: boolean;
  googleClientId: string | null;
  microsoftClientId: string | null;
  signIn: (body: Record<string, unknown>) => Promise<void>;
  signOut: () => Promise<void>;
}
const AuthContext = createContext<AuthContextValue | null>(null);
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<PortalUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [microsoftClientId, setMicrosoftClientId] = useState<string | null>(
    null,
  );
  useEffect(() => {
    let active = true;
    const refresh = () =>
      fetch("/api/auth", { cache: "no-store" })
        .then((r) => r.json())
        .then((data) => {
          if (active) {
            if (!data.user) selectWorkspace(null, "");
            setSession(data.user || null);
            setGoogleClientId(data.googleClientId || null);
            setMicrosoftClientId(data.microsoftClientId || null);
          }
        })
        .catch(() => {
          if (active) setSession(null);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    refresh();
    window.addEventListener("focus", refresh);
    window.localStorage.removeItem("oia_session_v1");
    window.sessionStorage.removeItem("oia-assistant-chat-v1");
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const signIn = useCallback(async (body: Record<string, unknown>) => {
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Sign-in failed.");
    selectWorkspace(null, "");
    setSession(data.user);
  }, []);
  // Reload after logout so protected component state cannot survive client navigation.
  const signOut = useCallback(async () => {
    const res = await fetch("/api/auth", { method: "DELETE" });
    if (!res.ok) throw new Error("Sign-out failed. Please try again.");
    selectWorkspace(null, "");
    setSession(null);
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- Clear all protected component state on logout.
    window.location.assign("/");
  }, []);
  return (
    <AuthContext.Provider
      value={{
        session,
        loading,
        googleClientId,
        microsoftClientId,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("AuthProvider required");
  return ctx;
}
