"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setNodeMaintenance, removeNode } from "@/lib/actions/admin";
import { btnSecondary, btnDanger } from "@/components/ui";

export function NodeControls({ nodeId, maintenance, serverCount }: { nodeId: string; maintenance: boolean; serverCount: number }) {
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setMsg(null);
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) setMsg(res.error ?? "Failed");
      router.refresh();
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        disabled={pending}
        onClick={() => run(() => setNodeMaintenance(nodeId, !maintenance))}
        className={btnSecondary}
      >
        {maintenance ? "End maintenance" : "Maintenance mode"}
      </button>
      <button
        disabled={pending || serverCount > 0}
        title={serverCount > 0 ? "Node still hosts servers" : "Remove node"}
        onClick={() => {
          if (confirm("Remove this node?")) run(() => removeNode(nodeId));
        }}
        className={btnDanger}
      >
        Remove
      </button>
      {msg && <span className="text-xs text-red-500">{msg}</span>}
    </div>
  );
}
