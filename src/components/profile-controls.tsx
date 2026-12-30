"use client";

import { useActionState, useTransition } from "react";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import { changePassword, updateTheme, revokeSession, revokeOtherSessions, type ProfileResult } from "@/lib/actions/profile";
import { inputClass, btnPrimary, Card } from "@/components/ui";
import { Monitor, Moon, Sun, LogOut } from "lucide-react";
import { formatDate } from "@/lib/utils";

export function PasswordForm() {
  const [state, formAction, pending] = useActionState<ProfileResult | null, FormData>(changePassword, null);

  return (
    <form action={formAction} className="grid gap-4 sm:grid-cols-3">
      {state?.error && (
        <div className="sm:col-span-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
          {state.error}
        </div>
      )}
      {state?.ok && (
        <div className="sm:col-span-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-600 dark:text-emerald-400">
          Password updated. Other sessions were signed out.
        </div>
      )}
      <input name="current" type="password" required placeholder="Current password" autoComplete="current-password" className={inputClass} />
      <input name="next" type="password" required minLength={8} placeholder="New password" autoComplete="new-password" className={inputClass} />
      <button type="submit" disabled={pending} className={btnPrimary}>
        {pending ? "Updating…" : "Update"}
      </button>
    </form>
  );
}

export function ThemeSelector({ current }: { current: string }) {
  const { setTheme } = useTheme();
  const [pending, startTransition] = useTransition();
  const options = [
    { key: "light", label: "Light", icon: Sun },
    { key: "dark", label: "Dark", icon: Moon },
    { key: "system", label: "System", icon: Monitor },
  ];

  return (
    <div className="flex gap-2">
      {options.map((o) => (
        <button
          key={o.key}
          disabled={pending}
          onClick={() => {
            setTheme(o.key);
            startTransition(async () => { await updateTheme(o.key); });
          }}
          className={`flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
            current === o.key ? "border-accent bg-accent/10 text-accent" : "border-border hover:bg-border/40"
          }`}
        >
          <o.icon className="h-4 w-4" />
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SessionList({ sessions }: { sessions: { id: string; ip: string | null; userAgent: string | null; createdAt: string; expiresAt: string; current: boolean }[] }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  return (
    <Card>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-semibold">Active sessions</h2>
        {sessions.length > 1 && (
          <button
            disabled={pending}
            onClick={() => startTransition(async () => { await revokeOtherSessions(); router.refresh(); })}
            className="text-xs text-red-500 hover:underline"
          >
            Sign out other sessions
          </button>
        )}
      </div>
      {sessions.length === 0 ? (
        <p className="text-sm text-muted">No active sessions.</p>
      ) : (
        <ul className="divide-y divide-border text-sm">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-4 py-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate">{s.userAgent ?? "Unknown device"}</span>
                  {s.current && (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-xs text-emerald-600 dark:text-emerald-400">This device</span>
                  )}
                </div>
                <div className="text-xs text-muted">
                  {s.ip ?? "unknown IP"} · since {formatDate(s.createdAt)}
                </div>
              </div>
              {!s.current && (
                <button
                  disabled={pending}
                  onClick={() => startTransition(async () => { await revokeSession(s.id); router.refresh(); })}
                  className="inline-flex items-center gap-1 text-xs text-red-500 hover:underline"
                >
                  <LogOut className="h-3 w-3" /> Revoke
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
