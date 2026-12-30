"use client";

import { useTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { activateSubscription, cancelSubscription, setPaymentStatus, grantCredits } from "@/lib/actions/billing";
import { btnSecondary } from "@/components/ui";

export function SubscriptionActions({ id, status }: { id: string; status: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<unknown>) => start(async () => { await fn(); router.refresh(); });
  return (
    <span className="flex gap-1">
      {status !== "active" && status !== "cancelled" && (
        <button disabled={pending} onClick={() => run(() => activateSubscription(id))} className="rounded bg-emerald-500/15 px-2 py-1 text-xs font-medium text-emerald-600 hover:bg-emerald-500/25 dark:text-emerald-400">
          Activate
        </button>
      )}
      {status === "active" && (
        <button disabled={pending} onClick={() => run(() => cancelSubscription(id))} className={btnSecondary}>
          Cancel
        </button>
      )}
    </span>
  );
}

export function PaymentStatusButtons({ id, status }: { id: string; status: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (s: "paid" | "failed" | "refunded") => start(async () => { await setPaymentStatus(id, s); router.refresh(); });
  if (status === "paid" || status === "refunded") return <span className="text-xs text-muted">—</span>;
  return (
    <span className="flex gap-1">
      <button disabled={pending} onClick={() => run("paid")} className="rounded bg-emerald-500/15 px-2 py-1 text-xs font-medium text-emerald-600 hover:bg-emerald-500/25 dark:text-emerald-400">Mark paid</button>
      <button disabled={pending} onClick={() => run("failed")} className="rounded bg-red-500/15 px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-500/25 dark:text-red-400">Mark failed</button>
    </span>
  );
}

export function GrantCreditsForm({ users }: { users: { id: string; label: string }[] }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const amount = Math.round(parseFloat(String(fd.get("amount") ?? "0")) * 100);
    const reason = String(fd.get("reason") ?? "").trim();
    start(async () => {
      const r = await grantCredits(String(fd.get("userId")), amount, reason);
      setMsg(r.ok ? "Credits granted." : r.error ?? "Failed.");
      if (r.ok) { e.currentTarget.reset(); router.refresh(); }
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-2">
      <label className="text-xs text-muted">
        User
        <select name="userId" required className="mt-1 block rounded-lg border border-border bg-background px-2 py-1.5 text-sm">
          {users.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
        </select>
      </label>
      <label className="text-xs text-muted">
        Amount ($)
        <input name="amount" type="number" step="0.01" min="0.01" required className="mt-1 block w-28 rounded-lg border border-border bg-background px-2 py-1.5 text-sm" />
      </label>
      <label className="text-xs text-muted grow">
        Reason
        <input name="reason" required maxLength={200} placeholder="e.g. refund, promo" className="mt-1 block w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm" />
      </label>
      <button disabled={pending} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
        {pending ? "Granting…" : "Grant credits"}
      </button>
      {msg && <span className="text-xs text-muted">{msg}</span>}
    </form>
  );
}
