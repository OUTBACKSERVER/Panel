export const instant = false;

import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canAccessServer, isServerOwnerOrStaff } from "@/lib/server-access";
import { Card, PageHeader } from "@/components/ui";
import { ServerStatusBadge } from "@/components/badges";
import { ServerControls } from "@/components/server-controls";
import { ServerTabs } from "@/components/server-tabs";
import { MetricsChart } from "@/components/metrics-chart";
import { ConsoleStream } from "@/components/console-stream";
import { FileManager } from "@/components/file-manager";
import { SnapshotManager } from "@/components/snapshot-manager";
import { SubuserManager } from "@/components/subuser-manager";
import { ServerSettings } from "@/components/server-settings";
import { PluginHtml } from "@/components/plugin-html";
import { listServerTabs, renderPluginPage } from "@/lib/plugins";
import { resolveServerGame } from "@/lib/server-game";
import {
  ArrowLeft,
  Cpu,
  HardDrive,
  MapPin,
  MemoryStick,
} from "lucide-react";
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
      subusers: {
        orderBy: { createdAt: "asc" },
        include: { user: { select: { username: true } } },
      },
    },
  });
  if (!server) notFound();
  if (!(await canAccessServer(user, server))) notFound();

  const canManage = isServerOwnerOrStaff(user, server);

  const transferNodes = server.nodeId
    ? await prisma.node.findMany({
        where: { id: { not: server.nodeId }, maintenance: false, status: "OPERATIONAL" },
        select: { id: true, name: true, location: true },
        orderBy: { name: "asc" },
      })
    : [];

  // Resolve which game/loader this server runs so plugins can target them.
  const { gameSlug, loader, version } = await resolveServerGame(server);
  const pluginTabDefs = await Promise.all(
    listServerTabs(gameSlug, loader).map(async (t) => {
      let result;
      try {
        result = await renderPluginPage(t.dir, t.page, { id: server.id, name: server.name, gameSlug, loader, version });
      } catch (e) {
        result = {
          title: "Plugin error",
          html: `<p class="text-sm text-red-500">${e instanceof Error ? e.message.replace(/</g, "&lt;") : "Plugin failed"}</p>`,
        };
      }
      if (!result) return null;
      return {
        id: `plugin-${t.dir}-${t.page}`,
        label: t.label,
        icon: "plugin",
        content: <PluginHtml html={result.html} />,
      };
    }),
  );
  const extraTabs = pluginTabDefs.filter((t): t is NonNullable<typeof t> => t !== null);

  const [latestMetrics, auditLogs] = await Promise.all([
    prisma.serverMetric.findFirst({
      where: { serverId: server.id },
      orderBy: { recordedAt: "desc" },
    }),
    prisma.auditLog.findMany({
      where: { targetType: "server", targetId: server.id },
      include: { actor: { select: { username: true } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);

  const overview = (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <Card>
          <h2 className="mb-4 font-semibold">Resource usage</h2>
          <MetricsChart serverId={server.id} />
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
  );

  const consoleTab = (
    <Card>
      {server.node ? (
        <ConsoleStream serverId={server.id} />
      ) : (
        <p className="text-sm text-muted">No node assigned — console unavailable.</p>
      )}
    </Card>
  );

  const filesTab = server.node ? (
    <FileManager serverId={server.id} />
  ) : (
    <Card>
      <p className="text-sm text-muted">No node assigned — file manager unavailable.</p>
    </Card>
  );

  const snapshotsTab = <SnapshotManager serverId={server.id} canManage={canManage} />;

  const subusersTab = (
    <SubuserManager
      serverId={server.id}
      canManage={canManage}
      subusers={server.subusers.map((s) => ({
        id: s.id,
        username: s.user.username,
        createdAt: s.createdAt.toISOString(),
      }))}
    />
  );

  const activityTab = (
    <Card>
      <h2 className="mb-4 font-semibold">Activity</h2>
      {auditLogs.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">No activity recorded for this server yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {auditLogs.map((log) => (
            <li key={log.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <div className="min-w-0">
                <span className="font-medium">{log.action}</span>
                {log.actor && <span className="text-muted"> by {log.actor.username}</span>}
              </div>
              <span className="shrink-0 text-xs text-muted">{formatDate(log.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );

  const settingsTab = (
    <ServerSettings
      serverId={server.id}
      canManage={canManage}
      initial={{
        name: server.name,
        description: server.description,
        crashRecovery: server.crashRecovery,
      }}
      notifyPrefs={
        server.notifyPrefs && typeof server.notifyPrefs === "object"
          ? (server.notifyPrefs as Record<string, boolean>)
          : {}
      }
      restartDaily={server.restartDaily}
      transferNodes={transferNodes}
      currentNodeName={server.node?.name ?? null}
      software={{ gameSlug, current: loader?.toUpperCase() ?? null, version }}
    />
  );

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
      </div>

      <ServerTabs
        tabs={[
          { id: "overview", label: "Overview", icon: "overview", content: overview },
          { id: "console", label: "Console", icon: "console", content: consoleTab },
          { id: "files", label: "Files", icon: "files", content: filesTab },
          { id: "snapshots", label: "Snapshots", icon: "snapshots", content: snapshotsTab },
          { id: "subusers", label: "Subusers", icon: "subusers", content: subusersTab },
          { id: "activity", label: "Activity", icon: "activity", content: activityTab },
          ...extraTabs,
          { id: "settings", label: "Settings", icon: "settings", content: settingsTab },
        ]}
      />
    </div>
  );
}
