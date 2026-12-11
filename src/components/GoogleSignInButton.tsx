'use client';

import { useEffect, useRef, useState } from 'react';
import Script from 'next/script';
import { useAuth } from '@/lib/AuthProvider';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential: string }) => void;
          }) => void;
          renderButton: (parent: HTMLElement, options: Record<string, string>) => void;
        };
      };
    };
  }
}

export default function GoogleSignInButton() {
  const { signIn, googleClientId: CLIENT_ID } = useAuth();
  const [error, setError] = useState('');
  const buttonRef = useRef<HTMLDivElement>(null);
  const [scriptReady, setScriptReady] = useState(false);

  useEffect(() => {
    if (!scriptReady || !CLIENT_ID || !buttonRef.current || !window.google) return;
    window.google.accounts.id.initialize({
      client_id: CLIENT_ID,
      callback: (response) => { setError(''); void signIn({ action: 'google', credential: response.credential }).catch(err => setError(err.message)); },
    });
    window.google.accounts.id.renderButton(buttonRef.current, {
      theme: 'outline',
      size: 'medium',
      type: 'standard',
      shape: 'pill',
      locale: 'en', // match the app, not the browser's language
    });
  }, [scriptReady, signIn, CLIENT_ID]);

  if (!CLIENT_ID) {
    return (
      <span
        className="rounded-full border border-dashed border-slate-300 px-3 py-1.5 text-xs text-slate-400"
        title="Set NEXT_PUBLIC_GOOGLE_CLIENT_ID (a Google Cloud OAuth Client ID) to enable sign-in"
      >
        Google Sign-In not configured
      </span>
    );
  }

  return (
    <>
      <Script
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onReady={() => setScriptReady(true)}
      />
      <div ref={buttonRef} />
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </>
  );
}
