"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Play, Square, RotateCcw, Trash2, Wrench } from "lucide-react";
import { serverAction, suspendServer, type ActionResult } from "@/lib/actions/servers";
import { btnPrimary, btnSecondary, btnDanger } from "@/components/ui";

export function ServerControls({
  serverId,
  status,
  isStaff,
}: {
  serverId: string;
  status: string;
  isStaff: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const run = (fn: () => Promise<ActionResult>) => {
    setError(null);
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) setError(res.error ?? "Action failed");
      router.refresh();
    });
  };

  const suspended = status === "SUSPENDED";
  const canPower = !suspended && status !== "PROVISIONING";

  return (
    <div className="flex flex-wrap items-center gap-2">
      {error && <span className="text-sm text-red-500">{error}</span>}
      <button
        disabled={pending || !canPower}
        onClick={() => run(() => serverAction(serverId, "start"))}
        className={btnPrimary}
        title="Start"
      >
        <Play className="h-4 w-4" /> Start
      </button>
      <button
        disabled={pending || !canPower}
        onClick={() => run(() => serverAction(serverId, "stop"))}
        className={btnSecondary}
        title="Stop"
      >
        <Square className="h-4 w-4" /> Stop
      </button>
      <button
        disabled={pending || !canPower}
        onClick={() => run(() => serverAction(serverId, "restart"))}
        className={btnSecondary}
        title="Restart"
      >
        <RotateCcw className="h-4 w-4" /> Restart
      </button>
      {isStaff && (
        <>
          <button
            disabled={pending}
            onClick={() => run(() => serverAction(serverId, "reinstall"))}
            className={btnSecondary}
            title="Reinstall"
          >
            <Wrench className="h-4 w-4" /> Reinstall
          </button>
          <button
            disabled={pending}
            onClick={() => run(() => suspendServer(serverId, !suspended))}
            className={btnSecondary}
          >
            {suspended ? "Unsuspend" : "Suspend"}
          </button>
          <button
            disabled={pending}
            onClick={() => {
              if (confirm("Permanently delete this server? This cannot be undone.")) {
                run(() => serverAction(serverId, "delete"));
              }
            }}
            className={btnDanger}
          >
            <Trash2 className="h-4 w-4" /> Delete
          </button>
        </>
      )}
      {!isStaff && (
        <button
          disabled={pending}
          onClick={() => {
            if (confirm("Permanently delete this server? This cannot be undone.")) {
              run(() => serverAction(serverId, "delete"));
            }
          }}
          className={btnDanger}
        >
          <Trash2 className="h-4 w-4" /> Delete
        </button>
      )}
    </div>
  );
}
