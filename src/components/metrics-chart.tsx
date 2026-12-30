"use client";

import { useEffect, useState } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";

const RANGES = [
  { key: "30m", label: "30m" },
  { key: "1h", label: "1h" },
  { key: "6h", label: "6h" },
  { key: "24h", label: "24h" },
  { key: "7d", label: "7d" },
  { key: "30d", label: "30d" },
];

interface MetricPoint {
  recordedAt: string;
  cpuPercent: number;
  memoryMb: number;
  diskMb: number;
  netRxBytes: number;
  netTxBytes: number;
}

export function MetricsChart({ serverId }: { serverId: string }) {
  const [range, setRange] = useState("1h");
  const [data, setData] = useState<MetricPoint[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/servers/${serverId}/metrics?range=${range}`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) {
          setData(d.metrics ?? []);
          setLoading(false);
        }
      })
      .catch(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [serverId, range]);

  const chartData = data.map((m) => ({
    t: new Date(m.recordedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    cpu: m.cpuPercent,
    ram: Math.round(m.memoryMb),
  }));

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1">
        {RANGES.map((r) => (
          <button
            key={r.key}
            onClick={() => {
              setLoading(true);
              setRange(r.key);
            }}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              range === r.key
                ? "bg-accent text-white"
                : "bg-border/40 text-muted hover:text-foreground"
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex h-56 items-center justify-center text-sm text-muted">Loading metrics…</div>
      ) : chartData.length === 0 ? (
        <div className="flex h-56 items-center justify-center text-sm text-muted">
          No metrics recorded yet. The node agent reports usage every 30 seconds while a server is online.
        </div>
      ) : (
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="t" tick={{ fontSize: 11, fill: "var(--muted)" }} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 11, fill: "var(--muted)" }} />
              <Tooltip
                contentStyle={{
                  background: "var(--card)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 12,
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="cpu" name="CPU %" stroke="#818cf8" dot={false} strokeWidth={2} />
              <Line type="monotone" dataKey="ram" name="RAM MiB" stroke="#34d399" dot={false} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
