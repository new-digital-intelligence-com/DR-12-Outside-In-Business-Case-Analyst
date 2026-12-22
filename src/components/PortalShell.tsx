"use client";
import { useAuth } from "@/lib/AuthProvider";
import AssistantSidebar from "./AssistantSidebar";
import { WorkspaceNav } from "./WorkspaceNav";
import { usePathname } from "next/navigation";
export default function PortalShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const { session } = useAuth();
  const home = usePathname() === "/";
  return (
    <div className="flex flex-1">
      {home && <WorkspaceNav analyst={session?.role === "analyst"} />}
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      {(session || home) && (
        <AssistantSidebar
          key={JSON.stringify([session?.id, session?.access])}
        />
      )}
    </div>
  );
}
