"use client";

import { useActionState, useState } from "react";
import { createServer, type ActionResult } from "@/lib/actions/servers";
import { inputClass, btnPrimary, Card } from "@/components/ui";

interface Props {
  nodes: { id: string; name: string; location: string }[];
  templates: { id: string; name: string; description: string; minMemoryMb: number; recommendedMemoryMb: number; minDiskMb: number; image: string }[];
  customers: { id: string; username: string; email: string }[];
  isStaff: boolean;
}

export function CreateServerForm({ nodes, templates, customers, isStaff }: Props) {
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(createServer, null);
  const [templateId, setTemplateId] = useState("");
  const [eulaAccepted, setEulaAccepted] = useState(false);
  const template = templates.find((t) => t.id === templateId);
  const needsEula = Boolean(template?.image.includes("minecraft"));

  return (
    <form action={formAction} className="space-y-6">
      {state?.error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
          {state.error}
        </div>
      )}

      <Card className="space-y-4">
        <h2 className="font-semibold">General</h2>
        <div>
          <label className="mb-1 block text-sm font-medium">Server name</label>
          <input name="name" required maxLength={64} placeholder="my-minecraft-server" className={inputClass} />
        </div>
        {isStaff && (
          <div>
            <label className="mb-1 block text-sm font-medium">Customer</label>
            <select name="userId" className={inputClass} defaultValue="">
              <option value="">— Create for myself —</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.username} ({c.email})</option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className="mb-1 block text-sm font-medium">Template</label>
          <select name="templateId" className={inputClass} value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
            <option value="">Custom / blank</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
          {template && <p className="mt-1 text-xs text-muted">{template.description}</p>}
          {needsEula && (
            <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
              <p className="font-medium text-amber-600 dark:text-amber-400">Minecraft EULA required</p>
              <p className="mt-1 text-xs text-muted">
                Mojang requires accepting the{" "}
                <a href="https://www.minecraft.net/en-us/eula" target="_blank" rel="noreferrer" className="text-accent underline">Minecraft EULA</a>{" "}
                before running a server.
              </p>
              <label className="mt-2 flex cursor-pointer items-center gap-2">
                <input type="checkbox" name="eulaAccepted" checked={eulaAccepted} onChange={(e) => setEulaAccepted(e.target.checked)} className="accent-[var(--accent)]" />
                <span>I have read and accept the Minecraft EULA</span>
              </label>
            </div>
          )}
        </div>
      </Card>

      <Card className="space-y-4">
        <h2 className="font-semibold">Resources</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-sm font-medium">RAM (MiB)</label>
            <input name="memoryMb" type="number" required min={template?.minMemoryMb ?? 128} step={128} defaultValue={template?.recommendedMemoryMb ?? 2048} className={inputClass} />
            {template && <p className="mt-1 text-xs text-muted">Min {template.minMemoryMb} MiB</p>}
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">CPU (%)</label>
            <input name="cpuPercent" type="number" required min={10} max={1600} step={10} defaultValue={100} className={inputClass} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Disk (MiB)</label>
            <input name="diskMb" type="number" required min={template?.minDiskMb ?? 512} step={512} defaultValue={5120} className={inputClass} />
            {template && <p className="mt-1 text-xs text-muted">Min {template.minDiskMb} MiB</p>}
          </div>
        </div>
      </Card>

      <Card className="space-y-4">
        <h2 className="font-semibold">Node</h2>
        {nodes.length === 0 ? (
          <p className="text-sm text-muted">No operational nodes available. Ask an administrator to add one.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {nodes.map((n) => (
              <label key={n.id} className="flex cursor-pointer items-center gap-3 rounded-lg border border-border p-3 has-checked:border-accent has-checked:bg-accent/5">
                <input type="radio" name="nodeId" value={n.id} required className="accent-[var(--accent)]" />
                <div>
                  <div className="text-sm font-medium">{n.name}</div>
                  <div className="text-xs text-muted">{n.location || "—"}</div>
                </div>
              </label>
            ))}
          </div>
        )}
      </Card>

      <button type="submit" disabled={pending || nodes.length === 0 || (needsEula && !eulaAccepted)} className={`${btnPrimary} w-full`}>
        {pending ? "Provisioning…" : needsEula && !eulaAccepted ? "Accept the EULA to continue" : "Create server"}
      </button>
    </form>
  );
}
