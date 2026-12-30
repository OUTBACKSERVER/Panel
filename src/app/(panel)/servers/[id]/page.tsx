export const instant = false;

import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Card, PageHeader } from "@/components/ui";
import { ServerStatusBadge } from "@/components/badges";
import { ServerControls } from "@/components/server-controls";
import { MetricsChart } from "@/components/metrics-chart";
import { ConsoleStream } from "@/components/console-stream";
import { ArrowLeft, Cpu, FolderOpen, HardDrive, MemoryStick, MapPin } from "lucide-react";
import { formatBytes, formatDate } from "@/lib/utils";


export default async function ServerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const isStaff = user.role !== "USER";

  const server = await prisma.server.findUnique({
    where: { id },
    include: {
      node: true,
      template: true,
      user: { select: { username: true, email: true } },
      recoveries: { orderBy: { createdAt: "desc" }, take: 10 },
    },
  });
  if (!server) notFound();
  if (!isStaff && server.userId !== user.id) notFound();

  const latestMetrics = await prisma.serverMetric.findFirst({
    where: { serverId: server.id },
    orderBy: { recordedAt: "desc" },
  });

  return (
    <div>
      <Link href="/servers" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> All servers
      </Link>

      <PageHeader
        title={server.name}
        description={`${server.template?.name ?? "Custom"} · ${server.node?.name ?? "Unassigned node"}`}
      >
        <ServerStatusBadge status={server.status} />
      </PageHeader>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <ServerControls serverId={server.id} status={server.status} isStaff={isStaff} />
        {server.node && (
          <Link href={`/servers/${server.id}/files`} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-border/40">
            <FolderOpen className="h-4 w-4" /> Files
          </Link>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <h2 className="mb-4 font-semibold">Resource usage</h2>
            <MetricsChart serverId={server.id} />
          </Card>

          <Card>
            <h2 className="mb-4 font-semibold">Console</h2>
            {server.node ? (
              <ConsoleStream serverId={server.id} />
            ) : (
              <p className="text-sm text-muted">No node assigned — console unavailable.</p>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <h2 className="mb-3 font-semibold">Allocation</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <dt className="flex items-center gap-2 text-muted"><MemoryStick className="h-4 w-4" /> RAM</dt>
                <dd className="font-medium">{(server.memoryMb / 1024).toFixed(1)} GiB</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="flex items-center gap-2 text-muted"><Cpu className="h-4 w-4" /> CPU</dt>
                <dd className="font-medium">{server.cpuPercent}%</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="flex items-center gap-2 text-muted"><HardDrive className="h-4 w-4" /> Disk</dt>
                <dd className="font-medium">{(server.diskMb / 1024).toFixed(1)} GiB</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="flex items-center gap-2 text-muted"><MapPin className="h-4 w-4" /> Node</dt>
                <dd className="font-medium">{server.node?.name ?? "—"}</dd>
              </div>
              {latestMetrics && (
                <>
                  <div className="flex items-center justify-between">
                    <dt className="text-muted">Live CPU</dt>
                    <dd className="font-medium">{latestMetrics.cpuPercent.toFixed(1)}%</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-muted">Live RAM</dt>
                    <dd className="font-medium">{formatBytes(BigInt(Math.round(latestMetrics.memoryMb * 1024 * 1024)))}</dd>
                  </div>
                </>
              )}
            </dl>
          </Card>

          <Card>
            <h2 className="mb-3 font-semibold">Details</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Owner</dt><dd>{isStaff ? server.user.username : "You"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">UUID</dt><dd className="font-mono text-xs">{server.uuid.slice(0, 8)}…</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Created</dt><dd>{formatDate(server.createdAt)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Crash recovery</dt><dd>{server.crashRecovery ? "Enabled" : "Disabled"}</dd></div>
            </dl>
          </Card>

          {server.recoveries.length > 0 && (
            <Card>
              <h2 className="mb-3 font-semibold">Recovery history</h2>
              <ul className="space-y-2 text-sm">
                {server.recoveries.map((r) => (
                  <li key={r.id} className="flex justify-between">
                    <span className="text-muted">{r.reason || "crash"} · {r.attempts} attempt{r.attempts === 1 ? "" : "s"}</span>
                    <span className="text-xs">{formatDate(r.createdAt)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
