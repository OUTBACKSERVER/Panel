"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save, Trash2 } from "lucide-react";
import {
  serverAction,
  updateServerResources,
  updateServerSettings,
} from "@/lib/actions/servers";
import { btnDanger, btnPrimary, Card, inputClass } from "@/components/ui";

export function ServerSettings({
  serverId,
  initial,
  isStaff,
  canManage,
}: {
  serverId: string;
  initial: { name: string; description: string; crashRecovery: boolean; memoryMb: number; cpuPercent: number; diskMb: number };
  isStaff: boolean;
  canManage: boolean;
}) {
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [crashRecovery, setCrashRecovery] = useState(initial.crashRecovery);
  const [memoryMb, setMemoryMb] = useState(String(initial.memoryMb));
  const [cpuPercent, setCpuPercent] = useState(String(initial.cpuPercent));
  const [diskMb, setDiskMb] = useState(String(initial.diskMb));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        setNotice("Saved.");
        router.refresh();
      } else {
        setError(res.error ?? "Save failed");
      }
    });
  };

  const dirty =
    name !== initial.name ||
    description !== initial.description ||
    crashRecovery !== initial.crashRecovery;

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-600 dark:text-emerald-400">
          {notice}
        </div>
      )}

      <Card>
        <h2 className="mb-4 font-semibold">General</h2>
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-sm text-muted">Server name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!canManage || pending}
              maxLength={64}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-muted">Description</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={!canManage || pending}
              maxLength={500}
              placeholder="Optional note shown to you"
              className={inputClass}
            />
          </div>
          <label className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={crashRecovery}
              onChange={(e) => setCrashRecovery(e.target.checked)}
              disabled={!canManage || pending}
              className="h-4 w-4 accent-accent"
            />
            <span>
              Crash recovery
              <span className="block text-xs text-muted">Automatically restart the server if it crashes.</span>
            </span>
          </label>
          {canManage && (
            <button
              disabled={pending || !dirty}
              onClick={() =>
                run(() => updateServerSettings(serverId, { name, description, crashRecovery }))
              }
              className={btnPrimary}
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save changes
            </button>
          )}
        </div>
      </Card>

      {isStaff && (
        <Card>
          <h2 className="mb-1 font-semibold">Resource limits</h2>
          <p className="mb-4 text-sm text-muted">
            Applied to the running container on the node. Values are committed to billing — change plans via admin.
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-sm text-muted">RAM (MB)</label>
              <input
                type="number"
                value={memoryMb}
                onChange={(e) => setMemoryMb(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm text-muted">CPU (%)</label>
              <input
                type="number"
                value={cpuPercent}
                onChange={(e) => setCpuPercent(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm text-muted">Disk (MB)</label>
              <input
                type="number"
                value={diskMb}
                onChange={(e) => setDiskMb(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <button
            disabled={pending}
            onClick={() =>
              run(() =>
                updateServerResources(serverId, Number(memoryMb), Number(cpuPercent), Number(diskMb)),
              )
            }
            className={`${btnPrimary} mt-4`}
          >
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Apply limits
          </button>
        </Card>
      )}

      {canManage && (
        <Card className="border-red-500/30">
          <h2 className="mb-1 font-semibold text-red-500">Danger zone</h2>
          <p className="mb-4 text-sm text-muted">
            Permanently delete this server, its files, and its snapshots on the node.
          </p>
          <button
            disabled={pending}
            onClick={() => {
              if (confirm(`Permanently delete "${initial.name}"? This cannot be undone.`)) {
                run(() => serverAction(serverId, "delete"));
              }
            }}
            className={btnDanger}
          >
            <Trash2 className="h-4 w-4" /> Delete server
          </button>
        </Card>
      )}
    </div>
  );
}
