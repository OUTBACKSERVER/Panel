"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserPlus, Users, X } from "lucide-react";
import { addServerSubuser, removeServerSubuser } from "@/lib/actions/servers";
import { btnPrimary, btnSecondary, Card, inputClass } from "@/components/ui";
import { formatDate } from "@/lib/utils";

export interface SubuserEntry {
  id: string;
  username: string;
  createdAt: string;
}

export function SubuserManager({
  serverId,
  subusers,
  canManage,
}: {
  serverId: string;
  subusers: SubuserEntry[];
  canManage: boolean;
}) {
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setError(null);
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) setError(res.error ?? "Action failed");
      router.refresh();
    });
  };

  return (
    <Card>
      <div className="mb-3 flex items-center gap-2">
        <Users className="h-5 w-5 text-muted" />
        <h2 className="font-semibold">Subusers</h2>
      </div>
      <p className="mb-4 text-sm text-muted">
        Subusers get access to this server&apos;s console, files, metrics, and power controls — but can&apos;t
        manage subusers, snapshots, or settings.
      </p>

      {canManage && (
        <form
          className="mb-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const u = username.trim();
            if (!u) return;
            run(() => addServerSubuser(serverId, u));
            setUsername("");
          }}
        >
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Panel username"
            className={`${inputClass} flex-1`}
          />
          <button type="submit" disabled={pending || !username.trim()} className={btnPrimary}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
            Add
          </button>
        </form>
      )}

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {subusers.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">No subusers — only you and staff can access this server.</p>
      ) : (
        <ul className="divide-y divide-border">
          {subusers.map((s) => (
            <li key={s.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{s.username}</div>
                <div className="text-xs text-muted">Added {formatDate(new Date(s.createdAt))}</div>
              </div>
              {canManage && (
                <button
                  disabled={pending}
                  onClick={() => {
                    if (confirm(`Remove ${s.username}'s access to this server?`)) {
                      run(() => removeServerSubuser(serverId, s.id));
                    }
                  }}
                  className={btnSecondary}
                  title="Remove access"
                >
                  <X className="h-4 w-4" /> Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
