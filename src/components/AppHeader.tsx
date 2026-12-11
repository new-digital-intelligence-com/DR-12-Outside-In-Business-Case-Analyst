'use client';
/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation clears protected state and honors unsaved-change prompts. */
import { useState } from 'react';
import { useAuth } from '@/lib/AuthProvider';
import { ROLE_LABELS } from '@/lib/portal/types';
import { AssistantToggle } from './AssistantSidebar';
export default function AppHeader() {
  const { session, signOut } = useAuth(); const [error, setError] = useState('');
  return <header className="print-hide border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-3">
    <a href="/" className="flex items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/ndi-logo.png" alt="New Digital Intelligence" width={1111} height={620} className="h-12 w-auto" />
      <span className="text-sm font-semibold text-slate-800">AI Opportunity Assessment</span>
    </a>
    {session ? <div className="flex flex-wrap items-center gap-3 text-xs"><span className="rounded-full bg-blue-50 px-3 py-1 text-blue-700">{ROLE_LABELS[session.role]}</span><span>{session.name}</span><AssistantToggle /><button className="rounded border border-slate-200 px-3 py-2" onClick={() => void signOut().catch(e => setError(e.message))}>Sign out</button></div> : <span className="text-xs text-slate-500">Analyst &amp; client portal</span>}
  </div>{error && <p role="alert">{error}</p>}</header>;
}
