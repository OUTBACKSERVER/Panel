export const instant = false;

import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader, Card, Badge, btnSecondary } from "@/components/ui";
import { NodeControls } from "@/components/admin-node-controls";
import { NodeHealthChart, type NodeHealthPoint } from "@/components/node-health-chart";
import { HealthBadge, ServerStatusBadge } from "@/components/badges";
import { formatDate } from "@/lib/utils";
import { effectiveNodeStatus } from "@/lib/node-status";
import { ArrowLeft, Container, AlertTriangle, Wrench } from "lucide-react";

export default async function NodeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("ADMIN");
  const { id } = await params;

  const node = await prisma.node.findUnique({
    where: { id },
    include: {
      health: { orderBy: { recordedAt: "desc" }, take: 1500 },
      servers: {
        orderBy: { createdAt: "desc" },
        include: { user: { select: { username: true } }, template: { select: { name: true } } },
      },
    },
  });
  if (!node) notFound();

  const [nodeStatus, health24h] = await Promise.all([
    prisma.nodeStatus.findUnique({ where: { nodeId: id } }),
    prisma.nodeHealth.findMany({
      where: { nodeId: id, recordedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
      orderBy: { recordedAt: "asc" },
      select: { cpuPercent: true, memPercent: true, diskPercent: true, loadAvg: true, dockerOk: true, recordedAt: true },
    }),
  ]);

  const latest = node.health[0];
  const eff = effectiveNodeStatus(node.lastSeenAt, nodeStatus?.status ?? node.status, node.maintenance);
  const status = eff.status;
  const expectedAgent = process.env.AGENT_LATEST_VERSION ?? "";
  const agentOutdated = Boolean(node.agentVersion && expectedAgent && node.agentVersion !== expectedAgent);
  const dockerFailures = health24h.filter((h) => !h.dockerOk).length;
  const crashedServers = node.servers.filter((s) => s.status === "CRASHED" || s.status === "OFFLINE");

  // Downsample to ~200 points for the chart.
  const step = Math.max(1, Math.floor(health24h.length / 200));
  const chartData: NodeHealthPoint[] = health24h.filter((_, i) => i % step === 0).map((h) => ({
    t: h.recordedAt.toISOString(),
    cpu: h.cpuPercent,
    mem: h.memPercent,
    disk: h.diskPercent,
    load: h.loadAvg,
    docker: h.dockerOk ? 1 : 0,
  }));

  const specs = [
    ["Memory", node.memoryMb ? `${Math.round(node.memoryMb / 1024)} GB` : "—"],
    ["Disk", node.diskMb ? `${Math.round(node.diskMb / 1024)} GB` : "—"],
    ["vCPU", node.cpuCores ? String(node.cpuCores) : "—"],
  ];

  return (
    <div>
      <Link href="/admin/nodes" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> All nodes
      </Link>

      <PageHeader
        title={node.name}
        description={`${node.scheme}://${node.fqdn}${node.location ? ` · ${node.location}` : ""}`}
      >
        <div className="flex items-center gap-2">
          {node.maintenance && (
            <Badge className="gap-1"><Wrench className="h-3 w-3" />Maintenance</Badge>
          )}
          <HealthBadge status={status} />
        </div>
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 className="mb-3 font-semibold">Resources — last 24h</h2>
          <NodeHealthChart data={chartData} />
          <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
            {[
              ["CPU", latest ? `${latest.cpuPercent.toFixed(0)}%` : "—"],
              ["RAM", latest ? `${latest.memPercent.toFixed(0)}%` : "—"],
              ["Disk", latest ? `${latest.diskPercent.toFixed(0)}%` : "—"],
              ["Load", latest ? latest.loadAvg.toFixed(2) : "—"],
            ].map(([label, v]) => (
              <div key={label} className="rounded-md bg-border/30 py-2">
                <div className="font-semibold">{v}</div>
                <div className="text-muted">{label}</div>
              </div>
            ))}
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <h2 className="mb-3 font-semibold">Node</h2>
            <dl className="space-y-2 text-sm">
              {specs.map(([k, v]) => (
                <div key={k} className="flex justify-between">
                  <dt className="text-muted">{k}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
              <div className="flex justify-between">
                <dt className="text-muted">Servers</dt>
                <dd className="font-medium">{node.servers.length}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Last heartbeat</dt>
                <dd className="font-medium">{node.lastSeenAt ? formatDate(node.lastSeenAt) : "never"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Agent version</dt>
                <dd className="font-medium">
                  {node.agentVersion || "unknown"}
                  {agentOutdated && <span className="ml-1 text-amber-500">(update → {expectedAgent})</span>}
                </dd>
              </div>
            </dl>
            <div className="mt-4">
              <NodeControls nodeId={node.id} maintenance={node.maintenance} serverCount={node.servers.length} />
            </div>
          </Card>

          <Card>
            <h2 className="mb-3 font-semibold">Health</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Docker</dt>
                <dd className="font-medium">{latest ? (latest.dockerOk ? "OK" : "FAILING") : "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Docker errors (24h)</dt>
                <dd className={dockerFailures > 0 ? "font-medium text-red-500" : "font-medium"}>{dockerFailures} sample{dockerFailures === 1 ? "" : "s"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Agent message</dt>
                <dd className="max-w-[10rem] truncate font-medium" title={nodeStatus?.message}>{nodeStatus?.message || "—"}</dd>
              </div>
            </dl>
            {dockerFailures > 0 && (
              <p className="mt-3 flex items-start gap-1.5 rounded-md border border-red-500/30 bg-red-500/10 px-2.5 py-2 text-xs text-red-600 dark:text-red-400">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Docker reported errors in {dockerFailures} health sample{dockerFailures === 1 ? "" : "s"} over the last 24h — check the agent console on the node.
              </p>
            )}
          </Card>
        </div>
      </div>

      <Card className="mt-4">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-semibold"><Container className="h-4 w-4 text-muted" /> Servers on this node</h2>
          <a href="/admin/servers" className={btnSecondary}>All servers</a>
        </div>
        {node.servers.length === 0 ? (
          <p className="text-sm text-muted">No servers hosted on this node.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted">
                  <th className="pb-2 pr-4 font-medium">Name</th>
                  <th className="pb-2 pr-4 font-medium">Owner</th>
                  <th className="pb-2 pr-4 font-medium">Template</th>
                  <th className="pb-2 pr-4 font-medium">Memory</th>
                  <th className="pb-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {node.servers.map((s) => (
                  <tr key={s.id} className="border-b border-border/50 last:border-0">
                    <td className="py-2.5 pr-4 font-medium">
                      <Link href={`/servers/${s.id}`} className="hover:text-brand hover:underline">{s.name}</Link>
                    </td>
                    <td className="py-2.5 pr-4 text-muted">{s.user.username}</td>
                    <td className="py-2.5 pr-4 text-muted">{s.template?.name ?? "—"}</td>
                    <td className="py-2.5 pr-4 text-muted">{s.memoryMb} MB</td>
                    <td className="py-2.5">
                      <ServerStatusBadge status={s.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {crashedServers.length > 0 && (
          <p className="mt-3 text-xs text-muted">
            {crashedServers.length} server{crashedServers.length === 1 ? "" : "s"} currently crashed or offline.
          </p>
        )}
      </Card>
    </div>
  );
}
