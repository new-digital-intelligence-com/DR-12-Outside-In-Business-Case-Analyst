"use client";
import { useEffect, useState } from "react";
import { broadcastResponseToMainFrame } from "@azure/msal-browser/redirect-bridge";
export default function MicrosoftReturn() {
  const [message, setMessage] = useState("Completing Microsoft sign-in…");
  useEffect(() => {
    void broadcastResponseToMainFrame().catch(() =>
      setMessage("Return to your assessment and try Microsoft sign-in again."),
    );
  }, []);
  return (
    <p role="status" className="p-8">
      {message}
    </p>
  );
}
