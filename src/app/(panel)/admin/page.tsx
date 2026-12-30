export const instant = false;

import { requireRole } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { Card, PageHeader } from "@/components/ui";
import { HealthBadge, ServerStatusBadge } from "@/components/badges";
import { formatDate } from "@/lib/utils";
import Link from "next/link";


export default async function AdminHome() {
  const user = await requireRole("ADMIN", "SUPPORT");
  if (user.role === "SUPPORT") {
    // Support staff land on the support queue.
    redirect("/admin/support");
  }

  const [
    totalUsers, totalServers, onlineServers, offlineServers,
    nodes, openTickets, recentUsers, recentPayments, recentServers, recentAudit,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.server.count(),
    prisma.server.count({ where: { status: "ONLINE" } }),
    prisma.server.count({ where: { status: { in: ["OFFLINE", "CRASHED"] } } }),
    prisma.node.findMany({ include: { health: { orderBy: { recordedAt: "desc" }, take: 1 } }, orderBy: { name: "asc" } }),
    prisma.supportTicket.count({ where: { status: { not: "CLOSED" } } }),
    prisma.user.findMany({ orderBy: { createdAt: "desc" }, take: 5, select: { id: true, username: true, email: true, createdAt: true, role: true } }),
    prisma.payment.findMany({ orderBy: { createdAt: "desc" }, take: 5 }),
    prisma.server.findMany({ orderBy: { createdAt: "desc" }, take: 5, include: { user: { select: { username: true } }, node: { select: { name: true } } } }),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 8, include: { actor: { select: { username: true } } } }),
  ]);

  return (
    <div>
      <PageHeader title="Admin dashboard" description="Platform overview and recent activity" />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Customers", totalUsers],
          ["Servers", totalServers],
          ["Online servers", onlineServers],
          ["Offline servers", offlineServers],
          ["Open tickets", openTickets],
          ["Nodes", nodes.length],
        ].map(([label, value]) => (
          <Card key={label as string}>
            <div className="text-sm text-muted">{label}</div>
            <div className="mt-1 text-3xl font-bold">{value}</div>
          </Card>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 font-semibold">Nodes</h2>
          <ul className="space-y-3">
            {nodes.map((n) => {
              const h = n.health[0];
              return (
                <li key={n.id} className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium">{n.name}</div>
                    <div className="text-xs text-muted">
                      {h ? `CPU ${h.cpuPercent.toFixed(0)}% · RAM ${h.memPercent.toFixed(0)}% · Disk ${h.diskPercent.toFixed(0)}%` : "No health data"}
                    </div>
                  </div>
                  <HealthBadge status={n.status} />
                </li>
              );
            })}
            {nodes.length === 0 && <li className="text-sm text-muted">No nodes registered.</li>}
          </ul>
        </Card>

        <Card>
          <h2 className="mb-4 font-semibold">Recent registrations</h2>
          <ul className="space-y-2 text-sm">
            {recentUsers.map((u) => (
              <li key={u.id} className="flex justify-between">
                <span>{u.username} <span className="text-muted">({u.email})</span></span>
                <span className="text-xs text-muted">{formatDate(u.createdAt)}</span>
              </li>
            ))}
            {recentUsers.length === 0 && <li className="text-muted">None yet.</li>}
          </ul>
        </Card>

        <Card>
          <h2 className="mb-4 font-semibold">Recent servers</h2>
          <ul className="space-y-2 text-sm">
            {recentServers.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2">
                <span className="truncate">{s.name} <span className="text-muted">by {s.user.username} · {s.node?.name ?? "no node"}</span></span>
                <ServerStatusBadge status={s.status} />
              </li>
            ))}
            {recentServers.length === 0 && <li className="text-muted">None yet.</li>}
          </ul>
        </Card>

        <Card>
          <h2 className="mb-4 font-semibold">Recent payments</h2>
          <ul className="space-y-2 text-sm">
            {recentPayments.map((p) => (
              <li key={p.id} className="flex justify-between">
                <span>{(p.amountCents / 100).toFixed(2)} {p.currency} <span className="text-muted">· {p.status}</span></span>
                <span className="text-xs text-muted">{formatDate(p.createdAt)}</span>
              </li>
            ))}
            {recentPayments.length === 0 && <li className="text-muted">No payments recorded.</li>}
          </ul>
        </Card>

        <Card className="lg:col-span-2">
          <h2 className="mb-4 font-semibold">Audit log</h2>
          <ul className="space-y-1.5 text-sm">
            {recentAudit.map((a) => (
              <li key={a.id} className="flex items-baseline justify-between gap-4">
                <span>
                  <span className="font-medium">{a.actor?.username ?? "system"}</span>{" "}
                  <span className="text-muted">{a.action}</span>
                  {a.targetType && <span className="text-muted"> on {a.targetType}:{a.targetId?.slice(0, 8)}</span>}
                </span>
                <span className="shrink-0 text-xs text-muted">{formatDate(a.createdAt)}</span>
              </li>
            ))}
            {recentAudit.length === 0 && <li className="text-muted">No audit entries yet.</li>}
          </ul>
          <Link href="/admin/settings" className="mt-3 inline-block text-xs text-accent hover:underline">Audit log retention is configured in Settings</Link>
        </Card>
      </div>
    </div>
  );
}
