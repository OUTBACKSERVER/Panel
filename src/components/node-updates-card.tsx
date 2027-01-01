"use client";

import { useState, useTransition } from "react";
import { updateNodeAgent } from "@/lib/actions/updates";
import { Card, btnSecondary } from "@/components/ui";
import { Server } from "lucide-react";

type NodeRow = {
  id: string;
  name: string;
  fqdn: string;
  location: string;
  agentVersion: string;
  status: string;
};

export function NodeUpdatesCard({ nodes }: { nodes: NodeRow[] }) {
  const [results, setResults] = useState<Record<string, { ok: boolean; msg: string }>>({});
  const [pending, start] = useTransition();

  const update = (nodeId: string) =>
    start(async () => {
      setResults((r) => ({ ...r, [nodeId]: { ok: true, msg: "Sending update…" } }));
      const res = await updateNodeAgent(nodeId);
      setResults((r) => ({
        ...r,
        [nodeId]: res.ok
          ? { ok: true, msg: "Update started — the agent will pull, rebuild and restart itself." }
          : { ok: false, msg: res.error ?? "Update failed" },
      }));
    });

  return (
    <Card className="p-5">
      <div className="mb-1 flex items-center gap-2">
        <Server className="h-4 w-4 text-muted" />
        <h2 className="font-semibold">Node agents</h2>
      </div>
      <p className="mb-4 text-sm text-muted">
        Trigger a self-update on each node — the agent pulls the latest code from GitHub,
        reinstalls dependencies, rebuilds and restarts itself.
      </p>
      {nodes.length === 0 ? (
        <p className="text-sm text-muted">No nodes registered.</p>
      ) : (
        <ul className="divide-y divide-border">
          {nodes.map((n) => {
            const r = results[n.id];
            return (
              <li key={n.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{n.name}</div>
                  <div className="text-xs text-muted">
                    {n.fqdn}
                    {n.location ? ` · ${n.location}` : ""}
                    {n.agentVersion ? ` · v${n.agentVersion}` : ""}
                  </div>
                  {r && <div className={`mt-1 text-xs ${r.ok ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"}`}>{r.msg}</div>}
                </div>
                <button type="button" onClick={() => update(n.id)} disabled={pending} className={btnSecondary}>
                  {pending ? "Working…" : "Update agent"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
