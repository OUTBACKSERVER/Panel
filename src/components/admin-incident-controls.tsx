"use client";

import { useActionState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createIncident, resolveIncident, type AdminResult } from "@/lib/actions/admin";
import { inputClass, btnPrimary, btnSecondary } from "@/components/ui";

export function IncidentForm({ serviceKeys = [] }: { serviceKeys?: { key: string; label: string }[] }) {
  const [state, formAction, pending] = useActionState<AdminResult | null, FormData>(createIncident, null);

  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-3">
      {state?.error && (
        <div className="sm:col-span-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">{state.error}</div>
      )}
      {state?.ok && <div className="sm:col-span-3 text-sm text-emerald-600 dark:text-emerald-400">Incident declared.</div>}
      <input name="title" required placeholder="Incident title" className={`${inputClass} sm:col-span-2`} />
      <select name="severity" className={inputClass} defaultValue="MAJOR_OUTAGE">
        <option value="DEGRADED">Degraded</option>
        <option value="MAJOR_OUTAGE">Major outage</option>
        <option value="MAINTENANCE">Maintenance</option>
      </select>
      <input name="message" placeholder="Initial update message" className={`${inputClass} sm:col-span-3`} />
      {serviceKeys.length > 0 && (
        <div className="sm:col-span-3">
          <div className="mb-1.5 text-xs font-medium text-muted">Affected services (none = all services)</div>
          <div className="flex flex-wrap gap-2">
            {serviceKeys.map((s) => (
              <label key={s.key} className="flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs hover:bg-border/30">
                <input type="checkbox" name="affected" value={s.key} className="accent-teal-600" />
                {s.label}
              </label>
            ))}
          </div>
        </div>
      )}
      <div className="sm:col-span-3">
        <button type="submit" disabled={pending} className={btnPrimary}>{pending ? "…" : "Declare incident"}</button>
      </div>
    </form>
  );
}

export function ResolveButton({ incidentId }: { incidentId: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <button
      disabled={pending}
      onClick={() => startTransition(async () => { await resolveIncident(incidentId); router.refresh(); })}
      className={btnSecondary}
    >
      Resolve
    </button>
  );
}
