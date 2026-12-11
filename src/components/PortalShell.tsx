"use client";
import { useAuth } from "@/lib/AuthProvider";
import AssistantSidebar from "./AssistantSidebar";
export default function PortalShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const { session } = useAuth();
  return (
    <div className="flex flex-1">
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      {session && <AssistantSidebar key={session.id} />}
    </div>
  );
}
