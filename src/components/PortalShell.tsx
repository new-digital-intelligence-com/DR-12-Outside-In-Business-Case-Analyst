"use client";
import { useAuth } from "@/lib/AuthProvider";
import AssistantSidebar from "./AssistantSidebar";
import { WorkspaceNav } from "./WorkspaceNav";
import { navigation } from "./tenancy/routing";
import { usePathname, useSearchParams } from "next/navigation";
export default function PortalShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const { session, loading } = useAuth();
  const { standalone, space, view } = navigation(session, useSearchParams());
  const home = usePathname() === "/";
  return (
    <div className="flex flex-1">
      {home && !loading && !standalone && (
        <WorkspaceNav analyst={session?.role === "analyst"} />
      )}
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      {!loading && (session || home) && (
        <AssistantSidebar
          key={JSON.stringify([
            session?.id,
            session?.access,
            space?.id,
            standalone && view,
          ])}
        />
      )}
    </div>
  );
}
