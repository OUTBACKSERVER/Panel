"use client";

import { useActionState } from "react";
import { createTicket, type TicketResult } from "@/lib/actions/tickets";
import { inputClass, btnPrimary } from "@/components/ui";
import { TICKET_CATEGORIES } from "@/components/badges";

export function NewTicketForm() {
  const [state, formAction, pending] = useActionState<TicketResult | null, FormData>(createTicket, null);

  return (
    <form action={formAction} className="space-y-3">
      {state?.error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
          {state.error}
        </div>
      )}
      <div>
        <label className="mb-1 block text-sm font-medium">Subject</label>
        <input name="subject" required minLength={4} maxLength={200} className={inputClass} placeholder="What's going on?" />
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium">Category</label>
        <select name="category" className={inputClass} defaultValue="general">
          {TICKET_CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>{c.label}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium">Priority</label>
        <select name="priority" className={inputClass} defaultValue="NORMAL">
          <option value="LOW">Low</option>
          <option value="NORMAL">Normal</option>
          <option value="HIGH">High</option>
          <option value="URGENT">Urgent</option>
        </select>
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium">Message</label>
        <textarea name="body" required minLength={10} rows={5} className={inputClass} placeholder="Describe the issue in detail…" />
      </div>
      <button type="submit" disabled={pending} className={`${btnPrimary} w-full`}>
        {pending ? "Creating…" : "Create ticket"}
      </button>
    </form>
  );
}
