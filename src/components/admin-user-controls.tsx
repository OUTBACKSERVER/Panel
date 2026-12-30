"use client";

import { useActionState, useTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { createUser, updateUser, deleteUser, revokeUserSessions, type AdminResult } from "@/lib/actions/admin";
import { inputClass, btnPrimary, btnSecondary, btnDanger } from "@/components/ui";
import type { UserRole, UserStatus } from "@/generated/prisma/client";

export function CreateUserForm() {
  const [state, formAction, pending] = useActionState<AdminResult | null, FormData>(createUser, null);

  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-5">
      {state?.error && (
        <div className="sm:col-span-5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
          {state.error}
        </div>
      )}
      {state?.ok && <div className="sm:col-span-5 text-sm text-emerald-600 dark:text-emerald-400">User created.</div>}
      <input name="username" required placeholder="Username" className={inputClass} />
      <input name="email" type="email" required placeholder="Email" className={inputClass} />
      <input name="password" type="password" placeholder="Password (optional)" className={inputClass} />
      <select name="role" className={inputClass} defaultValue="USER">
        <option value="USER">User</option>
        <option value="SUPPORT">Support</option>
        <option value="ADMIN">Admin</option>
      </select>
      <button type="submit" disabled={pending} className={btnPrimary}>{pending ? "…" : "Create"}</button>
    </form>
  );
}

export function AdminUserControls({ userId, role, status }: { userId: string; role: UserRole; status: UserStatus }) {
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();

  const run = (fn: () => Promise<AdminResult>) => {
    setMsg(null);
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) setMsg(res.error ?? "Failed");
      router.refresh();
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <select
        className={`${inputClass} w-auto px-2 py-1 text-xs`}
        value={role}
        disabled={pending}
        onChange={(e) => run(() => updateUser(userId, { role: e.target.value as UserRole }))}
      >
        <option value="USER">user</option>
        <option value="SUPPORT">support</option>
        <option value="ADMIN">admin</option>
      </select>
      <select
        className={`${inputClass} w-auto px-2 py-1 text-xs`}
        value={status}
        disabled={pending}
        onChange={(e) => run(() => updateUser(userId, { status: e.target.value as UserStatus }))}
      >
        <option value="ACTIVE">active</option>
        <option value="SUSPENDED">suspended</option>
        <option value="PENDING_VERIFICATION">pending</option>
      </select>
      <button
        disabled={pending}
        onClick={() => run(() => revokeUserSessions(userId))}
        className={btnSecondary}
        title="Revoke all sessions"
      >
        Revoke
      </button>
      <button
        disabled={pending}
        onClick={() => {
          if (confirm("Delete this user and all their data?")) run(() => deleteUser(userId));
        }}
        className={btnDanger}
      >
        Delete
      </button>
      {msg && <span className="text-xs text-red-500">{msg}</span>}
    </div>
  );
}
