"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { retryOrder, cancelOrder, markOrderProvisioned, assignOrderToNode } from "@/lib/actions/orders";
import { inputClass } from "@/components/ui";

export type NodeOption = { id: string; name: string; region: string; status: string };

export function OrderRowActions({ id, status, hasServer, manual, nodeKind, nodes }: {
  id: string;
  status: string;
  hasServer: boolean;
  manual: boolean;
  nodeKind?: "VPS" | "DEDICATED" | null;
  nodes?: NodeOption[];
}) {
  const [pending, start] = useTransition();
  const [nodeId, setNodeId] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  const run = (fn: () => Promise<{ ok: boolean; error?: string } | unknown>) =>
    start(async () => {
      const r = await fn();
      if (r && typeof r === "object" && "error" in r && r.error) setMsg(String(r.error));
      else setMsg(null);
      router.refresh();
    });

  if (hasServer || status === "PROVISIONED") return <span className="text-xs text-muted">—</span>;
  if (status === "CANCELLED") return <span className="text-xs text-muted">cancelled</span>;

  const actionable = ["PAID", "FAILED", "PROVISIONING", "PENDING_PAYMENT"].includes(status);

  return (
    <span className="flex flex-wrap items-center gap-1">
      {msg && <span className="text-xs text-red-500">{msg}</span>}
      {nodeKind ? (
        // VPS / dedicated — admin picks the external node, then assigns.
        actionable && (
          <span className="flex items-center gap-1">
            <select value={nodeId} onChange={(e) => setNodeId(e.target.value)} className={`${inputClass} !w-auto !px-2 !py-1 text-xs`}>
              <option value="">Node…</option>
              {(nodes ?? []).map((n) => (
                <option key={n.id} value={n.id}>{n.name}{n.region ? ` · ${n.region}` : ""}{n.status !== "online" ? " (offline)" : ""}</option>
              ))}
            </select>
            <button
              disabled={pending || !nodeId}
              onClick={() => run(() => assignOrderToNode(id, nodeId))}
              className="rounded bg-emerald-500/15 px-2 py-1 text-xs font-medium text-emerald-600 hover:bg-emerald-500/25 disabled:opacity-40 dark:text-emerald-400"
            >
              Assign
            </button>
            <button
              disabled={pending}
              onClick={() => run(() => markOrderProvisioned(id))}
              className="rounded bg-border/60 px-2 py-1 text-xs font-medium text-muted hover:bg-border"
              title="Mark done without linking a node"
            >
              Manual
            </button>
          </span>
        )
      ) : manual ? (
        actionable && (
          <button
            disabled={pending}
            onClick={() => run(() => markOrderProvisioned(id))}
            className="rounded bg-emerald-500/15 px-2 py-1 text-xs font-medium text-emerald-600 hover:bg-emerald-500/25 dark:text-emerald-400"
          >
            Mark provisioned
          </button>
        )
      ) : (
        ["FAILED", "PAID", "PROVISIONING"].includes(status) && (
          <button
            disabled={pending}
            onClick={() => run(() => retryOrder(id))}
            className="rounded bg-sky-500/15 px-2 py-1 text-xs font-medium text-sky-600 hover:bg-sky-500/25 dark:text-sky-400"
          >
            Retry
          </button>
        )
      )}
      {status !== "PROVISIONING" && (
        <button
          disabled={pending}
          onClick={() => { if (confirm("Cancel this order?")) run(() => cancelOrder(id)); }}
          className="rounded bg-red-500/15 px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-500/25 dark:text-red-400"
        >
          Cancel
        </button>
      )}
    </span>
  );
}
