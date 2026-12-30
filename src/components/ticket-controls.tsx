"use client";

import { useActionState, useTransition, useState } from "react";
import { replyToTicket, setTicketStatus, closeTicket, type TicketResult } from "@/lib/actions/tickets";
import { inputClass, btnPrimary, btnDanger, Card } from "@/components/ui";
import type { TicketStatus, TicketPriority } from "@/generated/prisma/client";
import { useRouter } from "next/navigation";

export function ReplyForm({ ticketId, closed }: { ticketId: string; closed: boolean }) {
  const bound = replyToTicket.bind(null, ticketId);
  const [state, formAction, pending] = useActionState<TicketResult | null, FormData>(bound, null);
  const router = useRouter();

  if (closed) {
    return <p className="text-sm text-muted">This ticket is closed. Staff can still reply.</p>;
  }

  return (
    <form
      action={async (fd) => {
        await formAction(fd);
        router.refresh();
      }}
      className="space-y-3"
    >
      {state?.error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
          {state.error}
        </div>
      )}
      <textarea name="body" required rows={4} className={inputClass} placeholder="Write a reply…" />
      <button type="submit" disabled={pending} className={btnPrimary}>
        {pending ? "Sending…" : "Send reply"}
      </button>
    </form>
  );
}

export function TicketAdminControls({
  ticketId,
  status,
  priority,
  assigneeId,
  staff,
}: {
  ticketId: string;
  status: TicketStatus;
  priority: TicketPriority;
  assigneeId: string | null;
  staff: { id: string; username: string }[];
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setMsg(null);
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) setMsg(res.error ?? "Failed");
      router.refresh();
    });
  };

  return (
    <Card className="flex flex-wrap items-center gap-3 py-3">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted">Staff controls</span>
      <select
        className={`${inputClass} w-auto py-1.5 text-xs`}
        value={status}
        disabled={pending}
        onChange={(e) => run(() => setTicketStatus(ticketId, e.target.value as TicketStatus))}
      >
        {(["OPEN", "IN_PROGRESS", "WAITING_CUSTOMER", "CLOSED"] as TicketStatus[]).map((s) => (
          <option key={s} value={s}>{s.replace(/_/g, " ")}</option>
        ))}
      </select>
      <select
        className={`${inputClass} w-auto py-1.5 text-xs`}
        value={priority}
        disabled={pending}
        onChange={(e) => run(() => setTicketStatus(ticketId, status, e.target.value as TicketPriority))}
      >
        {(["LOW", "NORMAL", "HIGH", "URGENT"] as TicketPriority[]).map((p) => (
          <option key={p} value={p}>{p.toLowerCase()}</option>
        ))}
      </select>
      <select
        className={`${inputClass} w-auto py-1.5 text-xs`}
        value={assigneeId ?? ""}
        disabled={pending}
        onChange={(e) => run(() => setTicketStatus(ticketId, status, priority, e.target.value))}
      >
        <option value="">Unassigned</option>
        {staff.map((s) => (
          <option key={s.id} value={s.id}>{s.username}</option>
        ))}
      </select>
      {status !== "CLOSED" && (
        <button disabled={pending} onClick={() => run(() => closeTicket(ticketId))} className={btnDanger}>
          Close
        </button>
      )}
      {msg && <span className="text-xs text-red-500">{msg}</span>}
    </Card>
  );
}
