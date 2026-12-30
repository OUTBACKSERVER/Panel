"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, Play, Square, RotateCw, Terminal, Folder, FileText, ChevronRight, RefreshCw } from "lucide-react";
import { getExternalServerLive, externalServerPower, externalServerConsole, getExternalFiles, readExternalFileAction, type LiveServer, type FileEntry } from "@/lib/actions/external";
import { Card, PageHeader } from "@/components/ui";
import type { ExternalNodeKind } from "@/generated/prisma/client";

function fmtBytes(n: unknown) {
  const v = typeof n === "number" ? n : null;
  if (v === null) return "—";
  if (v < 1024) return `${v} B/s`;
  if (v < 1048576) return `${(v / 1024).toFixed(1)} KB/s`;
  return `${(v / 1048576).toFixed(1)} MB/s`;
}

function fmtUptime(sec: unknown) {
  const s = typeof sec === "number" ? sec : 0;
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function Meter({ label, used, total, unit = "MB" }: { label: string; used: unknown; total: unknown; unit?: string }) {
  const u = typeof used === "number" ? used : 0;
  const t = typeof total === "number" && total > 0 ? total : null;
  const pct = t ? Math.min(100, Math.round((u / t) * 100)) : 0;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="text-muted">{label}</span>
        <span className="font-medium">{t ? `${u.toLocaleString()} / ${t.toLocaleString()} ${unit}` : "—"}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-border/60">
        <div className={`h-full rounded-full ${pct > 85 ? "bg-red-500" : pct > 65 ? "bg-amber-500" : "bg-accent"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function ExternalServerManager({ serverId, name, owner, nodeName, nodeKind, agentId, initialLive }: {
  serverId: string;
  name: string;
  owner: string;
  nodeName: string;
  nodeKind: ExternalNodeKind;
  agentId: string;
  initialLive: LiveServer;
}) {
  const [live, setLive] = useState<LiveServer>(initialLive);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [cmd, setCmd] = useState("");
  const [running, setRunning] = useState(false);
  const consoleEnd = useRef<HTMLDivElement>(null);

  // File browser state
  const [filePath, setFilePath] = useState("");
  const [entries, setEntries] = useState<FileEntry[] | null>(null);
  const [filesLoading, setFilesLoading] = useState(false);
  const [filesError, setFilesError] = useState<string | null>(null);
  const [viewFile, setViewFile] = useState<{ path: string; content: string; truncated?: boolean } | null>(null);
  const [fileLoading, setFileLoading] = useState(false);

  const kindLabel = nodeKind === "VPS" ? "VPS" : "Dedicated Server";
  const backHref = nodeKind === "VPS" ? "/vps" : "/dedicated";

  const poll = useCallback(async () => {
    const r = await getExternalServerLive(serverId);
    if (!("error" in r)) setLive(r);
  }, [serverId]);

  useEffect(() => {
    const t = setInterval(() => { void poll(); }, 5000);
    return () => clearInterval(t);
  }, [poll]);

  useEffect(() => { consoleEnd.current?.scrollIntoView({ behavior: "smooth" }); }, [live.console?.length]);

  const power = (action: "start" | "stop" | "restart") =>
    start(async () => {
      const r = await externalServerPower(serverId, action);
      setMsg(r.ok ? `${action} sent ✓` : r.error ?? "Failed");
      await poll();
    });

  const runCmd = () => {
    const command = cmd.trim();
    if (!command || running) return;
    setRunning(true);
    start(async () => {
      const r = await externalServerConsole(serverId, command);
      setMsg(r.ok ? null : r.error ?? "Failed");
      setCmd("");
      setRunning(false);
      await poll();
    });
  };

  const loadDir = useCallback(async (p: string) => {
    setFilesLoading(true);
    setFilesError(null);
    setViewFile(null);
    const r = await getExternalFiles(serverId, p);
    setFilesLoading(false);
    if (r.ok) { setEntries(r.entries ?? []); setFilePath(r.path ?? p); }
    else { setEntries(null); setFilesError(r.error ?? "Failed to list directory"); }
  }, [serverId]);

  useEffect(() => { void loadDir(""); }, [loadDir]);

  const openFile = async (p: string) => {
    setFileLoading(true);
    const r = await readExternalFileAction(serverId, p);
    setFileLoading(false);
    if (r.ok) setViewFile({ path: p, content: r.content ?? "", truncated: r.truncated });
    else setFilesError(r.error ?? "Could not read file");
  };

  const parentDir = (p: string) => {
    const isWin = /^[A-Za-z]:[\\/]/.test(p) || p.startsWith("\\\\");
    const parts = p.split(isWin ? /[\\/]+/ : "/").filter(Boolean);
    if (parts.length === 0) return p;
    if (isWin) return parts.length <= 1 ? p.slice(0, 3) : parts.slice(0, -1).join("\\");
    return "/" + parts.slice(0, -1).join("/");
  };

  const m = live.metrics ?? {};
  const num = (k: string) => (typeof m[k] === "number" ? (m[k] as number) : null);
  const status = live.status;

  return (
    <div>
      <Link href={backHref} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to {nodeKind === "VPS" ? "My VPS" : "Dedicated Servers"}
      </Link>
      <PageHeader
        title={name}
        description={`${kindLabel} · ${nodeName} · owner ${owner} · agent #${agentId.slice(0, 8)}`}
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          {/* Status + power */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className={`rounded-full px-3 py-1 text-sm font-medium ${status === "running" ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : status === "stopped" ? "bg-red-500/15 text-red-600 dark:text-red-400" : "bg-border/60 text-muted"}`}>
                  {status}
                </span>
                {msg && <span className="text-xs text-muted">{msg}</span>}
              </div>
              <div className="flex items-center gap-1.5">
                <button disabled={pending || status === "running"} onClick={() => power("start")} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-sm font-medium text-emerald-600 hover:bg-emerald-500/25 disabled:opacity-40 dark:text-emerald-400"><Play className="h-3.5 w-3.5" />Start</button>
                <button disabled={pending || status === "stopped"} onClick={() => power("stop")} className="inline-flex items-center gap-1.5 rounded-lg bg-red-500/15 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-500/25 disabled:opacity-40 dark:text-red-400"><Square className="h-3.5 w-3.5" />Stop</button>
                <button disabled={pending} onClick={() => power("restart")} className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500/15 px-3 py-1.5 text-sm font-medium text-sky-600 hover:bg-sky-500/25 disabled:opacity-40 dark:text-sky-400"><RotateCw className="h-3.5 w-3.5" />Restart</button>
              </div>
            </div>
          </Card>

          {/* Console */}
          <Card>
            <h2 className="mb-3 flex items-center gap-2 font-semibold"><Terminal className="h-4 w-4" /> Console</h2>
            <div className="mb-3 max-h-80 overflow-y-auto rounded-lg bg-black/80 p-3 font-mono text-xs text-emerald-300 dark:bg-black">
              {(live.console ?? []).length === 0 && <p className="text-white/40">No console output yet — run a command below.</p>}
              {(live.console ?? []).map((c, i) => (
                <pre key={i} className="mb-2 whitespace-pre-wrap break-words">{c.text}</pre>
              ))}
              <div ref={consoleEnd} />
            </div>
            <div className="flex gap-2">
              <input
                value={cmd}
                onChange={(e) => setCmd(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") runCmd(); }}
                placeholder='Run a command… e.g. "uname -a" or "dir"'
                className="flex-1 rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm outline-none focus:border-accent"
                disabled={running}
              />
              <button onClick={runCmd} disabled={running || !cmd.trim()} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-40">
                {running ? "…" : "Run"}
              </button>
            </div>
            <p className="mt-2 text-xs text-muted">Commands run on the host through the node agent with the agent's privileges (SYSTEM/admin on Windows, root via systemd on Linux) — sudo and root commands work. In production this should be wired to the VM's serial console or SSH.</p>
          </Card>

          {/* Files */}
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-semibold"><Folder className="h-4 w-4" /> Files</h2>
              <button onClick={() => void loadDir(filePath)} disabled={filesLoading} className="rounded p-1 text-muted hover:text-foreground" title="Refresh"><RefreshCw className={`h-4 w-4 ${filesLoading ? "animate-spin" : ""}`} /></button>
            </div>
            <div className="mb-2 flex items-center gap-1 font-mono text-xs text-muted">
              <button onClick={() => void loadDir("")} className="hover:text-foreground">root</button>
              {filePath && filePath !== "/" && filePath !== "C:\\" && (
                <>
                  <ChevronRight className="h-3 w-3" />
                  <span className="truncate">{filePath}</span>
                </>
              )}
            </div>
            {filesError && <p className="mb-2 text-xs text-red-500">{filesError}</p>}
            {viewFile ? (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-mono text-xs"><FileText className="h-3.5 w-3.5" />{viewFile.path}</span>
                  <button onClick={() => setViewFile(null)} className="text-xs text-accent hover:underline">Back to files</button>
                </div>
                <pre className="max-h-96 overflow-auto rounded-lg bg-black/80 p-3 font-mono text-xs text-emerald-300 dark:bg-black">
                  {viewFile.content || "(empty file)"}
                  {viewFile.truncated && "\n\n… truncated at 200 KB"}
                </pre>
              </div>
            ) : (
              <div className="max-h-96 overflow-y-auto rounded-lg border border-border">
                {filesLoading && <p className="p-3 text-xs text-muted">Loading…</p>}
                {!filesLoading && entries?.length === 0 && <p className="p-3 text-xs text-muted">Empty directory</p>}
                {entries?.map((e) => {
                  const full = filePath && !filePath.endsWith("/") && !filePath.endsWith("\\") ? `${filePath}${filePath.includes("\\") ? "\\" : "/"}${e.name}` : `${filePath}${e.name}`;
                  return (
                    <button
                      key={e.name}
                      onClick={() => e.type === "dir" ? void loadDir(full) : void openFile(full)}
                      className="flex w-full items-center gap-2 border-b border-border/50 px-3 py-1.5 text-left font-mono text-xs last:border-0 hover:bg-border/30"
                    >
                      {e.type === "dir" ? <Folder className="h-3.5 w-3.5 shrink-0 text-amber-500" /> : <FileText className="h-3.5 w-3.5 shrink-0 text-sky-500" />}
                      <span className="flex-1 truncate">{e.name}</span>
                      <span className="shrink-0 text-muted">{e.type === "dir" ? "" : `${(e.size / 1024).toFixed(1)} KB`}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {!viewFile && filePath && filePath !== "/" && (
              <button onClick={() => void loadDir(parentDir(filePath))} className="mt-2 text-xs text-accent hover:underline">← Parent directory</button>
            )}
          </Card>
        </div>

        {/* Metrics */}
        <Card>
          <h2 className="mb-4 font-semibold">Usage{typeof m.platform === "string" ? ` · ${m.platform}` : ""}</h2>
          <div className="space-y-4">
            <Meter label="CPU" used={num("cpuPercent")} total={100} unit="%" />
            <Meter label="Memory" used={num("memUsedMb")} total={num("memTotalMb")} />
            <Meter label="Storage" used={num("diskUsedMb")} total={num("diskTotalMb")} />
            <div className="grid grid-cols-2 gap-3 border-t border-border pt-4 text-sm">
              <div><div className="text-xs text-muted">Network in</div><div className="font-medium">{fmtBytes(num("netRxBytesPerSec"))}</div></div>
              <div><div className="text-xs text-muted">Network out</div><div className="font-medium">{fmtBytes(num("netTxBytesPerSec"))}</div></div>
              <div><div className="text-xs text-muted">Uptime</div><div className="font-medium">{fmtUptime(num("uptimeSec"))}</div></div>
              <div><div className="text-xs text-muted">CPU cores</div><div className="font-medium">{num("cpuCores") ?? "—"}</div></div>
            </div>
            {live.metrics === null && <p className="text-xs text-muted">No metrics yet — the agent may be offline or an older version. Metrics need agent v1.1+.</p>}
          </div>
        </Card>
      </div>
    </div>
  );
}
