"use client";
import { usePathname } from "next/navigation";
import { AuthProvider } from "@/lib/AuthProvider";
import PortalShell from "./PortalShell";
import AppHeader from "./AppHeader";
export default function PortalFrame({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  // The Microsoft redirect bridge must run independently of the application shell.
  if (pathname === "/auth/microsoft") return children;
  return (
    <AuthProvider>
      <PortalShell>
        <AppHeader />
        {children}
      </PortalShell>
    </AuthProvider>
  );
}
