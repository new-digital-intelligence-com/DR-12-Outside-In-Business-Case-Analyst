"use client";
import GoogleSignInButton from "./GoogleSignInButton";
import ClientSignIn from "./ClientSignIn";
export default function PortalLogin() {
  return (
    <main className="mx-auto w-full max-w-md px-5 py-14">
      <p className="text-sm font-semibold text-blue-700">NDI / BUSINESS CASE</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">
        Sign in to your workspace
      </h1>
      <p className="mt-4 text-sm leading-6 text-slate-600">
        Sign in with the address assigned by your administrator. NDI Admins
        choose a workspace first. Client Users can review assessments shared
        with their organisation.
      </p>
      <section className="mt-7 space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="font-semibold">NDI team</h2>
        <p className="text-sm text-slate-600">
          Sign in with your NDI Google Workspace account.
        </p>
        <GoogleSignInButton />
      </section>
      <details className="mt-5 rounded-2xl border border-slate-200 bg-white p-6">
        <summary className="cursor-pointer font-semibold">
          NDI client admins and client users
        </summary>
        <div className="mt-5">
          <ClientSignIn />
        </div>
      </details>
    </main>
  );
}
