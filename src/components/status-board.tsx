"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, Wrench } from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Card } from "@/components/ui";
import { HealthBadge } from "@/components/badges";
import { cn, formatDate } from "@/lib/utils";
import type { HealthStatus } from "@/generated/prisma/client";

interface HistoryPoint {
  t: string;
  up: number;
  latency: number | null;
  level: "up" | "degraded" | "down";
}

interface ServiceMetrics {
  uptime24: number;
  downtimeMin24: number;
  avgLatency: number | null;
  history: HistoryPoint[];
}

interface StatusPayload {
  services: {
    key: string; label: string; status: HealthStatus; message: string; updatedAt: string;
    metrics: ServiceMetrics | null;
  }[];
  nodes: {
    id: string; name: string; location: string; status: HealthStatus; message: string;
    maintenance: boolean;
    lastSeenAt: string | null; cpu: number | null; memory: number | null; disk: number | null;
  }[];
  incidents: {
    id: string; title: string; status: string; severity: HealthStatus;
    affected: string[]; updates: { at?: string; message?: string }[]; createdAt: string;
  }[];
  resolvedIncidents: { id: string; title: string; resolvedAt: string | null; severity: HealthStatus }[];
  maintenance: {
    id: string; title: string; description: string; status: string;
    startsAt: string; endsAt: string | null; targets: unknown;
  }[];
  updatedAt: string;
}

const REFRESH_SECONDS = 30;

const LEVEL_COLOR: Record<HistoryPoint["level"], string> = {
  up: "bg-emerald-500",
  degraded: "bg-amber-500",
  down: "bg-red-500",
};

function UptimeStrip({ history }: { history: HistoryPoint[] }) {
  if (history.length === 0) return null;
  return (
    <div className="flex h-6 w-full gap-px overflow-hidden rounded">
      {history.map((p, i) => (
        <div
          key={i}
          title={`${new Date(p.t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} — ${p.level}${p.latency != null ? ` · ${p.latency}ms` : ""}`}
          className={cn("flex-1", LEVEL_COLOR[p.level])}
        />
      ))}
    </div>
  );
}

function LatencyChart({ history }: { history: HistoryPoint[] }) {
  const data = history
    .filter((p) => p.latency != null)
    .map((p) => ({
      t: new Date(p.t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      latency: p.latency,
    }));
  if (data.length < 2) return null;
  return (
    <div className="h-24">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -18 }}>
          <defs>
            <linearGradient id="latFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0d9488" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#0d9488" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis dataKey="t" tick={{ fontSize: 9, fill: "var(--muted)" }} interval="preserveStartEnd" tickLine={false} />
          <YAxis tick={{ fontSize: 9, fill: "var(--muted)" }} tickLine={false} axisLine={false} />
          <Tooltip
            contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }}
            formatter={(v) => [`${v} ms`, "Latency"]}
          />
          <Area type="monotone" dataKey="latency" stroke="#0d9488" fill="url(#latFill)" strokeWidth={1.5} dot={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function ServiceCard({ service, incidents }: { service: StatusPayload["services"][number]; incidents: StatusPayload["incidents"] }) {
  const m = service.metrics;
  const related = incidents.filter((i) => i.affected.length === 0 || i.affected.includes(service.key));
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-medium">{service.label}</div>
          {service.message && <div className="mt-0.5 text-xs text-muted">{service.message}</div>}
        </div>
        <HealthBadge status={service.status} />
      </div>

      {m && (
        <>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-md bg-border/30 py-2">
              <div className="text-sm font-semibold">{m.uptime24.toFixed(2)}%</div>
              <div className="text-[10px] uppercase tracking-wide text-muted">Uptime 24h</div>
            </div>
            <div className="rounded-md bg-border/30 py-2">
              <div className="text-sm font-semibold">{m.downtimeMin24}m</div>
              <div className="text-[10px] uppercase tracking-wide text-muted">Downtime</div>
            </div>
            <div className="rounded-md bg-border/30 py-2">
              <div className="text-sm font-semibold">{m.avgLatency != null ? `${m.avgLatency}ms` : "—"}</div>
              <div className="text-[10px] uppercase tracking-wide text-muted">Avg latency</div>
            </div>
          </div>

          <div className="mt-3">
            <UptimeStrip history={m.history} />
            <div className="mt-1 flex justify-between text-[10px] text-muted">
              <span>24h ago</span>
              <span className="flex gap-2">
                <span className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-sm bg-emerald-500" />up</span>
                <span className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-sm bg-amber-500" />degraded</span>
                <span className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-sm bg-red-500" />down</span>
              </span>
              <span>now</span>
            </div>
          </div>

          <div className="mt-2">
            <LatencyChart history={m.history} />
          </div>
        </>
      )}

      {related.length > 0 && (
        <div className="mt-4 border-t border-border pt-3">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Incidents</div>
          <ul className="space-y-1.5">
            {related.slice(0, 3).map((i) => (
              <li key={i.id} className="text-xs">
                <span className="font-medium">{i.title}</span>
                <span className="ml-2 text-muted">{i.status.replace(/_/g, " ").toLowerCase()}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

export function StatusBoard({ initial }: { initial: StatusPayload }) {
  const [data, setData] = useState(initial);
  const [countdown, setCountdown] = useState(REFRESH_SECONDS);
  const [refreshing, setRefreshing] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/status", { cache: "no-store" });
      if (res.ok) setData(await res.json());
    } finally {
      setRefreshing(false);
      setCountdown(REFRESH_SECONDS);
    }
  }, []);

  useEffect(() => {
    timer.current = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          refresh();
          return REFRESH_SECONDS;
        }
        return c - 1;
      });
    }, 1000);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [refresh]);

  const overall =
    data.services.some((s) => s.status === "MAJOR_OUTAGE" || s.status === "OFFLINE") ||
    data.nodes.some((n) => n.status === "MAJOR_OUTAGE" || n.status === "OFFLINE")
      ? "major"
      : data.services.some((s) => s.status !== "OPERATIONAL") || data.nodes.some((n) => n.status !== "OPERATIONAL")
        ? "degraded"
        : "operational";

  const banner = {
    operational: "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400",
    degraded: "bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-400",
    major: "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-400",
  }[overall];

  return (
    <div className="space-y-6">
      <div className={cn("rounded-xl border px-5 py-4 text-sm font-medium", banner)}>
        {overall === "operational"
          ? "All systems operational"
          : overall === "degraded"
            ? "Some systems are experiencing degraded performance"
            : "Major service disruption in progress"}
        {data.incidents.length > 0 && ` · ${data.incidents.length} active incident${data.incidents.length === 1 ? "" : "s"}`}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>
          Last updated: {formatDate(data.updatedAt)} · auto-refresh in {countdown}s
        </span>
        <button
          onClick={refresh}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-border/40 disabled:opacity-50"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
          Refresh now
        </button>
      </div>

      {data.maintenance.length > 0 && (
        <Card>
          <h2 className="mb-3 font-semibold">Scheduled maintenance</h2>
          <ul className="space-y-3">
            {data.maintenance.map((m) => (
              <li key={m.id} className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-3 text-sm">
                <div className="font-medium">{m.title}</div>
                <div className="mt-0.5 text-xs text-muted">
                  {formatDate(m.startsAt)}
                  {m.endsAt ? ` → ${formatDate(m.endsAt)}` : ""} · {m.status.replace(/_/g, " ").toLowerCase()}
                </div>
                {m.description && <p className="mt-1 text-xs text-muted">{m.description}</p>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div>
        <h2 className="mb-3 font-semibold">Services</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {data.services.map((s) => (
            <ServiceCard key={s.key} service={s} incidents={data.incidents} />
          ))}
          {data.services.length === 0 && <Card className="py-8 text-center text-sm text-muted">No services registered.</Card>}
        </div>
      </div>

      <Card>
        <h2 className="mb-4 font-semibold">Nodes</h2>
        <ul className="divide-y divide-border">
          {data.nodes.map((n) => (
            <li key={n.id} className="py-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium">
                    {n.name}
                    {n.maintenance && (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                        <Wrench className="h-3 w-3" /> Maintenance
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-muted">
                    {n.location || "—"}
                    {n.lastSeenAt ? ` · seen ${formatDate(n.lastSeenAt)}` : " · never seen"}
                  </div>
                </div>
                <HealthBadge status={n.status} />
              </div>
              {(n.cpu !== null || n.memory !== null || n.disk !== null) && (
                <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
                  {[
                    ["CPU", n.cpu],
                    ["RAM", n.memory],
                    ["Disk", n.disk],
                  ].map(([label, v]) => (
                    <div key={label as string} className="rounded bg-border/30 py-1.5">
                      <span className="font-semibold">{v === null ? "—" : `${Number(v).toFixed(0)}%`}</span>
                      <span className="ml-1 text-muted">{label}</span>
                    </div>
                  ))}
                </div>
              )}
              {n.message && <div className="mt-1 text-xs text-muted">{n.message}</div>}
            </li>
          ))}
          {data.nodes.length === 0 && <li className="py-3 text-sm text-muted">No nodes registered.</li>}
        </ul>
      </Card>

      <Card>
        <h2 className="mb-4 font-semibold">Incidents</h2>
        {data.incidents.length === 0 && data.resolvedIncidents.length === 0 ? (
          <p className="text-sm text-muted">No incidents reported.</p>
        ) : (
          <ul className="space-y-3">
            {data.incidents.map((i) => (
              <li key={i.id} className="rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-sm">{i.title}</span>
                  <HealthBadge status={i.severity} />
                  <span className="text-xs text-muted">{i.status.replace(/_/g, " ").toLowerCase()} · {formatDate(i.createdAt)}</span>
                </div>
                {i.affected.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {i.affected.map((k) => {
                      const label = data.services.find((s) => s.key === k)?.label ?? k;
                      return (
                        <span key={k} className="rounded bg-border/50 px-1.5 py-0.5 text-[10px] text-muted">{label}</span>
                      );
                    })}
                  </div>
                )}
                {i.updates.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs text-muted">
                    {i.updates.slice(-3).map((u, idx) => (
                      <li key={idx}>• {u.message}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
            {data.resolvedIncidents.length > 0 && (
              <li className="pt-2">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Resolved</div>
                <ul className="space-y-1 text-sm text-muted">
                  {data.resolvedIncidents.map((i) => (
                    <li key={i.id} className="flex justify-between">
                      <span>{i.title}</span>
                      <span className="text-xs">{formatDate(i.resolvedAt)}</span>
                    </li>
                  ))}
                </ul>
              </li>
            )}
          </ul>
        )}
      </Card>
    </div>
  );
}
