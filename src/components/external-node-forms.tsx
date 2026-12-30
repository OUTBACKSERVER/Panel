"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addExternalNode, deleteExternalNode, testExternalNode, linkExternalServer,
  unlinkExternalServer, externalServerPower, type ExtResult,
} from "@/lib/actions/external";
import { inputClass, btnPrimary } from "@/components/ui";

function Err({ state }: { state: ExtResult | null }) {
  return state?.error ? <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">{state.error}</div> : null;
}

export function AddNodeForm({ kind }: { kind: "VPS" | "DEDICATED" }) {
  const [state, formAction, pending] = useActionState<ExtResult | null, FormData>(addExternalNode, null);
  return (
    <form action={formAction} className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <input type="hidden" name="kind" value={kind} />
      <input name="name" required placeholder="Node name (e.g. Sydney VPS host)" className={inputClass} />
      <div className="grid grid-cols-3 gap-2">
        <input name="host" required placeholder="Host / IP" className={`${inputClass} col-span-2`} />
        <input name="port" type="number" required defaultValue={8080} min={1} max={65535} placeholder="Port" className={inputClass} />
      </div>
      <input name="token" required placeholder="Agent token (8+ chars)" className={inputClass} />
      <p className="text-xs text-muted">The agent exposes <code>/v1/health</code>, <code>/v1/servers/:id/status</code> and <code>/v1/servers/:id/power</code> on this host:port, authenticated with this bearer token.</p>
      <Err state={state} />
      <button disabled={pending} className={`${btnPrimary} w-full`}>{pending ? "Adding…" : "Add node"}</button>
    </form>
  );
}

export function NodeRowActions({ nodeId }: { nodeId: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? "Online ✓" : r.error ?? "Failed");
      router.refresh();
    });
  return (
    <span className="flex items-center gap-1.5">
      {msg && <span className="text-xs text-muted">{msg}</span>}
      <button disabled={pending} onClick={() => run(() => testExternalNode(nodeId))} className="rounded bg-sky-500/15 px-2 py-1 text-xs font-medium text-sky-600 hover:bg-sky-500/25 dark:text-sky-400">
        Test
      </button>
      <button
        disabled={pending}
        onClick={() => { if (confirm("Remove this node? Linked servers must be unlinked first.")) run(() => deleteExternalNode(nodeId)); }}
        className="rounded bg-red-500/15 px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-500/25 dark:text-red-400"
      >
        Remove
      </button>
    </span>
  );
}

export function LinkServerForm({ nodeId, users }: { nodeId: string; users: { id: string; label: string }[] }) {
  const [state, formAction, pending] = useActionState<ExtResult | null, FormData>(linkExternalServer, null);
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="nodeId" value={nodeId} />
      <label className="text-xs text-muted">Customer
        <select name="userId" required className={`${inputClass} mt-1 w-44`}>
          {users.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
        </select>
      </label>
      <label className="text-xs text-muted">Server name
        <input name="name" required maxLength={64} placeholder="e.g. web-01" className={`${inputClass} mt-1 w-36`} />
      </label>
      <label className="text-xs text-muted">Agent server ID (optional)
        <input name="externalId" maxLength={120} placeholder="leave blank to set later" className={`${inputClass} mt-1 w-44`} />
      </label>
      <Err state={state} />
      <button disabled={pending} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white">{pending ? "…" : "Link"}</button>
    </form>
  );
}

export function UnlinkButton({ serverId }: { serverId: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button
      disabled={pending}
      onClick={() => { if (confirm("Unlink this server from the customer?")) start(async () => { await unlinkExternalServer(serverId); router.refresh(); }); }}
      className="rounded px-2 py-1 text-xs text-red-500 hover:bg-red-500/10"
    >
      ✕
    </button>
  );
}

export function ExternalPowerButtons({ serverId, status }: { serverId: string; status: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  const run = (action: "start" | "stop" | "restart") =>
    start(async () => {
      const r = await externalServerPower(serverId, action);
      setMsg(r.ok ? "Sent ✓" : r.error ?? "Failed");
      router.refresh();
    });
  return (
    <span className="flex items-center gap-1.5">
      {msg && <span className="text-xs text-muted">{msg}</span>}
      <button disabled={pending || status === "running"} onClick={() => run("start")} className="rounded bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-600 hover:bg-emerald-500/25 dark:text-emerald-400">Start</button>
      <button disabled={pending || status === "stopped"} onClick={() => run("stop")} className="rounded bg-red-500/15 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-500/25 dark:text-red-400">Stop</button>
      <button disabled={pending} onClick={() => run("restart")} className="rounded bg-sky-500/15 px-2.5 py-1 text-xs font-medium text-sky-600 hover:bg-sky-500/25 dark:text-sky-400">Restart</button>
    </span>
  );
}
