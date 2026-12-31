"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, History, Loader2, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import {
  createServerSnapshot,
  deleteServerSnapshot,
  listServerSnapshots,
  restoreServerSnapshot,
} from "@/lib/actions/servers";
import { btnDanger, btnPrimary, btnSecondary, Card, inputClass } from "@/components/ui";
import { formatBytes, formatDate } from "@/lib/utils";

interface Snapshot {
  name: string;
  size: number;
  created: number;
}

export function SnapshotManager({ serverId, canManage }: { serverId: string; canManage: boolean }) {
  const [snapshots, setSnapshots] = useState<Snapshot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const load = useCallback(async () => {
    const res = await listServerSnapshots(serverId);
    if (res.ok) {
      setSnapshots((res.snapshots as Snapshot[]) ?? []);
      setError(null);
    } else {
      setError(res.error);
      setSnapshots([]);
    }
  }, [serverId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setError(null);
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) setError(res.error ?? "Action failed");
      await load();
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      <Card>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Snapshots</h2>
          <button onClick={load} className="rounded-lg border border-border p-1.5 hover:bg-border/40" title="Refresh">
            <RefreshCw className={`h-4 w-4 ${snapshots === null ? "animate-spin" : ""}`} />
          </button>
        </div>
        <p className="mb-4 text-sm text-muted">
          Snapshots are stored on the node and capture the server&apos;s files. Creating or restoring one briefly stops the server.
        </p>

        {canManage && (
          <form
            className="mb-4 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const n = name.trim();
              if (!n) return;
              run(() => createServerSnapshot(serverId, n));
              setName("");
            }}
          >
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Snapshot name (e.g. before-update)"
              maxLength={64}
              className={`${inputClass} flex-1`}
            />
            <button type="submit" disabled={pending || !name.trim()} className={btnPrimary}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
              Create
            </button>
          </form>
        )}

        {error && (
          <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        {snapshots === null ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading snapshots…
          </div>
        ) : snapshots.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted">No snapshots yet.</div>
        ) : (
          <ul className="divide-y divide-border">
            {snapshots.map((s) => (
              <li key={s.name} className="flex items-center gap-3 py-2.5">
                <History className="h-4 w-4 shrink-0 text-muted" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{s.name}</div>
                  <div className="text-xs text-muted">
                    {formatBytes(BigInt(s.size))} · {formatDate(new Date(s.created))}
                  </div>
                </div>
                {canManage && (
                  <div className="flex gap-1">
                    <button
                      disabled={pending}
                      onClick={() => {
                        if (
                          confirm(
                            `Restore "${s.name}"? This replaces ALL current server files and cannot be undone.`,
                          )
                        ) {
                          run(() => restoreServerSnapshot(serverId, s.name));
                        }
                      }}
                      className={btnSecondary}
                      title="Restore — wipes current files"
                    >
                      <RotateCcw className="h-4 w-4" /> Restore
                    </button>
                    <button
                      disabled={pending}
                      onClick={() => {
                        if (confirm(`Delete snapshot "${s.name}"?`)) {
                          run(() => deleteServerSnapshot(serverId, s.name));
                        }
                      }}
                      className={btnDanger}
                      title="Delete"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
