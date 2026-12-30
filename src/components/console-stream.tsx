"use client";

import { useEffect, useRef, useState } from "react";

export function ConsoleStream({ serverId }: { serverId: string }) {
  const [logs, setLogs] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/api/servers/${serverId}/console`);
        const data = await res.json();
        if (cancelled) return;
        if (res.ok) {
          setLogs(data.logs ?? []);
          setError(null);
        } else {
          setError(data.error ?? "Failed to load console");
        }
      } catch {
        if (!cancelled) setError("Failed to reach panel API");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    poll();
    const t = setInterval(poll, 5000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [serverId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  if (loading) return <div className="text-sm text-muted">Connecting to console…</div>;

  if (error) {
    return (
      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-600 dark:text-amber-400">
        Console unavailable: {error}
      </div>
    );
  }

  if (logs.length === 0) {
    return <div className="text-sm text-muted">No console output yet.</div>;
  }

  return (
    <div className="max-h-80 overflow-y-auto rounded-lg bg-black/80 p-3 font-mono text-xs text-emerald-300">
      {logs.map((line, i) => (
        <div key={i} className="whitespace-pre-wrap break-all">{line}</div>
      ))}
      <div ref={bottomRef} />
    </div>
  );
}
