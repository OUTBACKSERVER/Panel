"use client";

import { useActionState } from "react";
import { createAnnouncement, type AdminResult } from "@/lib/actions/admin";
import { inputClass, btnPrimary } from "@/components/ui";

export function AnnouncementForm() {
  const [state, formAction, pending] = useActionState<AdminResult | null, FormData>(createAnnouncement, null);

  return (
    <form action={formAction} className="space-y-3">
      {state?.error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">{state.error}</div>
      )}
      {state?.ok && <div className="text-sm text-emerald-600 dark:text-emerald-400">Announcement created.</div>}
      <input name="title" required placeholder="Title" className={inputClass} />
      <textarea name="body" required rows={3} placeholder="Message body…" className={inputClass} />
      <div className="flex items-center gap-6 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="pinned" className="accent-[var(--accent)]" /> Pin to top
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="publish" defaultChecked className="accent-[var(--accent)]" /> Publish immediately
        </label>
      </div>
      <button type="submit" disabled={pending} className={btnPrimary}>{pending ? "…" : "Create"}</button>
    </form>
  );
}
