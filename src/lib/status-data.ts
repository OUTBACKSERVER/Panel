import { prisma } from "@/lib/prisma";
import { effectiveNodeStatus } from "@/lib/node-status";

export interface ServiceHistoryPoint {
  t: string; // ISO bucket start
  up: number; // 0-100 uptime fraction within bucket
  latency: number | null; // avg latency ms
  level: "up" | "degraded" | "down"; // worst status in bucket
}

export interface ServiceMetrics {
  uptime24: number; // percent
  downtimeMin24: number;
  avgLatency: number | null;
  history: ServiceHistoryPoint[];
}

const BUCKET_MS = 30 * 60 * 1000; // 30-minute buckets → 48 points/day

function bucketLevel(statuses: string[]): ServiceHistoryPoint["level"] {
  if (statuses.some((s) => s === "OFFLINE" || s === "MAJOR_OUTAGE")) return "down";
  if (statuses.some((s) => s !== "OPERATIONAL")) return "degraded";
  return "up";
}

async function serviceMetrics(keys: string[]): Promise<Record<string, ServiceMetrics>> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const rows = await prisma.serviceMetric.findMany({
    where: { key: { in: keys }, checkedAt: { gte: since } },
    select: { key: true, status: true, latencyMs: true, checkedAt: true },
    orderBy: { checkedAt: "asc" },
  });

  const out: Record<string, ServiceMetrics> = {};
  for (const key of keys) {
    const pts = rows.filter((r) => r.key === key);
    const buckets = new Map<number, { statuses: string[]; lat: number[] }>();
    for (const r of pts) {
      const b = Math.floor(r.checkedAt.getTime() / BUCKET_MS) * BUCKET_MS;
      const bucket = buckets.get(b) ?? { statuses: [], lat: [] };
      bucket.statuses.push(r.status);
      if (r.latencyMs != null) bucket.lat.push(r.latencyMs);
      buckets.set(b, bucket);
    }

    const history: ServiceHistoryPoint[] = [...buckets.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([t, b]) => ({
        t: new Date(t).toISOString(),
        up: b.statuses.length ? (b.statuses.filter((s) => s === "OPERATIONAL").length / b.statuses.length) * 100 : 0,
        latency: b.lat.length ? Math.round(b.lat.reduce((a, x) => a + x, 0) / b.lat.length) : null,
        level: bucketLevel(b.statuses),
      }));

    const operational = pts.filter((p) => p.status === "OPERATIONAL").length;
    const latencies = pts.map((p) => p.latencyMs).filter((x): x is number => x != null);
    out[key] = {
      uptime24: pts.length ? (operational / pts.length) * 100 : 100,
      downtimeMin24: pts.length ? Math.round(((pts.length - operational) / pts.length) * 24 * 60) : 0,
      avgLatency: latencies.length ? Math.round(latencies.reduce((a, x) => a + x, 0) / latencies.length) : null,
      history,
    };
  }
  return out;
}

// Short-lived cache — /api/status is polled by the board and the public status
// site; the 24h metrics scan is too heavy to run per request.
const CACHE_TTL_MS = 15_000;
const globalForStatus = globalThis as unknown as { __statusPayload?: { at: number; data: unknown } };

export async function getStatusPayload() {
  if (globalForStatus.__statusPayload && Date.now() - globalForStatus.__statusPayload.at < CACHE_TTL_MS) {
    return globalForStatus.__statusPayload.data as Awaited<ReturnType<typeof buildStatusPayload>>;
  }
  const data = await buildStatusPayload();
  globalForStatus.__statusPayload = { at: Date.now(), data };
  return data;
}

async function buildStatusPayload() {
  const [services, nodes, openIncidents, resolvedIncidents, maintenance, nodeStatuses, metrics] = await Promise.all([
    prisma.serviceStatus.findMany({ orderBy: { key: "asc" } }),
    prisma.node.findMany({
      orderBy: { name: "asc" },
      include: { health: { orderBy: { recordedAt: "desc" }, take: 1 } },
    }),
    prisma.incident.findMany({ where: { status: { not: "RESOLVED" } }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.incident.findMany({ where: { status: "RESOLVED" }, orderBy: { resolvedAt: "desc" }, take: 20 }),
    prisma.maintenanceWindow.findMany({
      where: { status: { in: ["SCHEDULED", "IN_PROGRESS"] } },
      orderBy: { startsAt: "asc" },
    }),
    prisma.nodeStatus.findMany(),
    prisma.serviceStatus
      .findMany({ select: { key: true } })
      .then((s) => serviceMetrics(s.map((x) => x.key))),
  ]);

  const statusByNode = new Map(nodeStatuses.map((n) => [n.nodeId, n]));

  return {
    services: services.map((s) => ({
      key: s.key,
      label: s.label,
      status: s.status,
      message: s.message,
      updatedAt: s.updatedAt.toISOString(),
      metrics: metrics[s.key] ?? null,
    })),
    nodes: nodes.map((n) => {
      const ns = statusByNode.get(n.id);
      const eff = effectiveNodeStatus(n.lastSeenAt, ns?.status ?? "OFFLINE", n.maintenance);
      return {
        id: n.id,
        name: n.name,
        location: n.location,
        status: eff.status,
        stale: eff.stale,
        message: ns?.message ?? (eff.stale ? "No heartbeat" : ""),
        maintenance: n.maintenance,
        lastSeenAt: n.lastSeenAt?.toISOString() ?? null,
        cpu: n.health[0]?.cpuPercent ?? null,
        memory: n.health[0]?.memPercent ?? null,
        disk: n.health[0]?.diskPercent ?? null,
      };
    }),
    incidents: openIncidents.map((i) => ({
      id: i.id,
      title: i.title,
      status: i.status,
      severity: i.severity,
      affected: (i.affected as string[]) ?? [],
      updates: (i.updates ?? []) as { at?: string; message?: string }[],
      createdAt: i.createdAt.toISOString(),
    })),
    resolvedIncidents: resolvedIncidents.map((i) => ({
      id: i.id,
      title: i.title,
      resolvedAt: i.resolvedAt?.toISOString() ?? null,
      severity: i.severity,
    })),
    maintenance: maintenance.map((m) => ({
      id: m.id,
      title: m.title,
      description: m.description,
      status: m.status,
      startsAt: m.startsAt.toISOString(),
      endsAt: m.endsAt?.toISOString() ?? null,
      targets: m.targets,
    })),
    updatedAt: new Date().toISOString(),
  };
}
