"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createNode, createLocalNode, setNodeMaintenance, removeNode, type AdminResult } from "@/lib/actions/admin";
import { inputClass, btnPrimary, btnSecondary, btnDanger } from "@/components/ui";

export function CreateNodeForm() {
  const [state, formAction, pending] = useActionState<AdminResult | null, FormData>(createNode, null);
  const [localSecret, setLocalSecret] = useState<string | null>(null);
  const [localPending, startLocal] = useTransition();

  return (
    <div className="space-y-3">
    <form action={formAction} className="grid gap-3 sm:grid-cols-3">
      {state?.error && (
        <div className="sm:col-span-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
          {state.error}
        </div>
      )}
      {state?.ok && <div className="sm:col-span-3 text-sm text-emerald-600 dark:text-emerald-400">Node registered. Copy its secret from the node record for the agent installer.</div>}
      <input name="name" required placeholder="Node name (e.g. eu-1)" className={inputClass} />
      <input name="fqdn" required placeholder="FQDN or IP (e.g. node1.example.com)" className={inputClass} />
      <select name="scheme" className={inputClass} defaultValue="https">
        <option value="https">https</option>
        <option value="http">http</option>
      </select>
      <input name="location" placeholder="Location (e.g. Frankfurt)" className={inputClass} />
      <div className="flex gap-2 sm:col-span-3">
        <button type="submit" disabled={pending} className={btnPrimary}>{pending ? "…" : "Register node"}</button>
        <button
          type="button"
          disabled={localPending}
          className={btnSecondary}
          onClick={() =>
            startLocal(async () => {
              const res = await createLocalNode();
              if (res.ok && res.secret) setLocalSecret(res.secret);
            })
          }
        >
          {localPending ? "…" : "+ Add local node (this PC)"}
        </button>
      </div>
      {localSecret && (
        <div className="sm:col-span-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm">
          <div className="font-medium text-emerald-600 dark:text-emerald-400">Local node created.</div>
          <div className="mt-1 text-xs text-muted">Put this in <code>apps/node-agent/.env</code> as <code>NODE_SECRET</code>:</div>
          <code className="mt-1 block break-all rounded bg-black/40 px-2 py-1 font-mono text-xs">{localSecret}</code>
        </div>
      )}
    </form>
    </div>
  );
}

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
