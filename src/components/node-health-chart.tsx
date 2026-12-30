"use client";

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

export interface NodeHealthPoint {
  t: string;
  cpu: number;
  mem: number;
  disk: number;
  load: number;
  docker: number; // 1 ok / 0 fail
}

export function NodeHealthChart({ data }: { data: NodeHealthPoint[] }) {
  const chartData = data.map((p) => ({
    t: new Date(p.t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    cpu: Number(p.cpu.toFixed(1)),
    mem: Number(p.mem.toFixed(1)),
    disk: Number(p.disk.toFixed(1)),
    load: Number(p.load.toFixed(2)),
    docker: p.docker,
  }));

  if (chartData.length === 0) {
    return <div className="flex h-56 items-center justify-center text-sm text-muted">No health data yet — the agent reports every 30s.</div>;
  }

  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="t" tick={{ fontSize: 10, fill: "var(--muted)" }} interval="preserveStartEnd" />
          <YAxis tick={{ fontSize: 10, fill: "var(--muted)" }} domain={[0, 100]} />
          <Tooltip
            contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Line type="monotone" dataKey="cpu" name="CPU %" stroke="#0d9488" dot={false} strokeWidth={1.5} />
          <Line type="monotone" dataKey="mem" name="RAM %" stroke="#38bdf8" dot={false} strokeWidth={1.5} />
          <Line type="monotone" dataKey="disk" name="Disk %" stroke="#f59e0b" dot={false} strokeWidth={1.5} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
