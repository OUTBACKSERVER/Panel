"use client";

import { useActionState } from "react";
import { login, type AuthResult } from "@/lib/actions/auth";
import { inputClass, btnPrimary } from "@/components/ui";
import { Server, ShieldCheck, Activity, Zap, Mail, Lock, ArrowRight } from "lucide-react";

const WEBSITE = process.env.NEXT_PUBLIC_WEBSITE_URL ?? "http://localhost:3001";

const highlights = [
  { icon: Server, text: "Isolated Docker containers per server" },
  { icon: Activity, text: "Live metrics, console & analytics" },
  { icon: Zap, text: "Instant provisioning from templates" },
  { icon: ShieldCheck, text: "Automatic crash recovery & 2FA" },
];

export function LoginView({ panelName, tagline }: { panelName: string; tagline: string }) {
  const [state, formAction, pending] = useActionState<AuthResult | null, FormData>(login, null);

  return (
    <div className="flex min-h-screen">
      {/* Brand panel */}
      <div className="hidden w-1/2 flex-col justify-between border-r border-border bg-card p-12 lg:flex">
        <div className="text-[15px] font-semibold tracking-tight">
          {panelName}
          <span className="ml-2 rounded border border-border px-1.5 py-0.5 align-middle text-[10px] font-medium uppercase tracking-wider text-muted">Panel</span>
        </div>
        <div>
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">Hosting that runs<br />down under.</h2>
          <p className="mt-3 max-w-sm text-sm text-muted">
            {tagline || "Manage game servers, bots and web apps from one professional control panel."}
          </p>
          <ul className="mt-8 space-y-3">
            {highlights.map((h) => (
              <li key={h.text} className="flex items-center gap-3 text-sm text-muted">
                <h.icon className="h-4 w-4 text-brand" /> {h.text}
              </li>
            ))}
          </ul>
        </div>
        <div className="text-xs text-muted">© {panelName} · panel.outbackservers.xyz</div>
      </div>

      {/* Form panel */}
      <div className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 text-center lg:hidden">
            <h1 className="text-xl font-semibold tracking-tight">{panelName}</h1>
            <p className="mt-1 text-xs uppercase tracking-wider text-muted">Control Panel</p>
          </div>

          <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
          <p className="mt-1 text-sm text-muted">Sign in to your control panel</p>

          <form action={formAction} className="mt-8 space-y-4 rounded-lg border border-border bg-card p-6 shadow-sm">
            {state?.error && (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {state.error}
              </div>
            )}
            <div>
              <label className="mb-1.5 block text-sm font-medium">Email</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input name="email" type="email" required autoComplete="email" placeholder="you@example.com" className={`${inputClass} pl-9`} />
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium">Password</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input name="password" type="password" required autoComplete="current-password" placeholder="••••••••" className={`${inputClass} pl-9`} />
              </div>
            </div>
            {state?.totpRequired && (
              <div>
                <label className="mb-1.5 block text-sm font-medium">Two-factor code</label>
                <input
                  name="totp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="6-digit code or backup code"
                  className={`${inputClass} font-mono`}
                  autoFocus
                />
                <p className="mt-1 text-xs text-muted">From your authenticator app, or a backup recovery code.</p>
              </div>
            )}
            <button type="submit" disabled={pending} className={`${btnPrimary} w-full`}>
              {pending ? "Signing in…" : "Sign in"}
              {!pending && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-muted">
            No account?{" "}
            <a href={`${WEBSITE}/register`} className="font-medium text-brand hover:underline">
              Create one on our website
            </a>
          </p>
          <p className="mt-2 text-center text-xs text-muted">
            <a href={`${WEBSITE}/status`} className="hover:text-foreground">System status</a>
          </p>
        </div>
      </div>
    </div>
  );
}
