"use client";

import { useTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { setServiceStatus } from "@/lib/actions/admin";
import { inputClass, btnSecondary } from "@/components/ui";
import { HealthBadge } from "@/components/badges";
import type { HealthStatus } from "@/generated/prisma/client";

export function ServiceStatusControls({ services }: { services: { key: string; label: string; status: HealthStatus; message: string }[] }) {
  const [pending, startTransition] = useTransition();
  const [messages, setMessages] = useState<Record<string, string>>({});
  const router = useRouter();

  const save = (key: string, status: HealthStatus, message: string) => {
    startTransition(async () => {
      const res = await setServiceStatus(key, status, message);
      setMessages((m) => ({ ...m, [key]: res.ok ? "Saved" : "Failed" }));
      router.refresh();
    });
  };

  return (
    <ul className="divide-y divide-border">
      {services.map((s) => (
        <li key={s.key} className="flex flex-wrap items-center gap-3 py-3">
          <div className="w-56">
            <div className="text-sm font-medium">{s.label}</div>
            <HealthBadge status={s.status} />
          </div>
          <select
            className={`${inputClass} w-40 py-1.5 text-xs`}
            defaultValue={s.status}
            disabled={pending}
            onChange={(e) => save(s.key, e.target.value as HealthStatus, s.message)}
          >
            <option value="OPERATIONAL">Operational</option>
            <option value="DEGRADED">Degraded</option>
            <option value="MAJOR_OUTAGE">Major outage</option>
            <option value="MAINTENANCE">Maintenance</option>
            <option value="OFFLINE">Offline</option>
          </select>
          <input
            className={`${inputClass} flex-1 py-1.5 text-xs`}
            placeholder="Status message (optional)"
            defaultValue={s.message}
            disabled={pending}
          />
          <button
            disabled={pending}
            onClick={(e) => {
              const input = (e.currentTarget.previousElementSibling as HTMLInputElement);
              save(s.key, s.status, input?.value ?? "");
            }}
            className={btnSecondary}
          >
            Save msg
          </button>
          {messages[s.key] && <span className="text-xs text-muted">{messages[s.key]}</span>}
        </li>
      ))}
    </ul>
  );
}
