export const instant = false;

import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Card, PageHeader } from "@/components/ui";
import { ServerStatusBadge } from "@/components/badges";
import { formatDate } from "@/lib/utils";
import { Server, ArrowRight } from "lucide-react";


export default async function DashboardPage() {
  const user = await requireUser();

  const [servers, announcements, notifications, recentActivity, openTickets] = await Promise.all([
    prisma.server.findMany({
      where: { userId: user.id },
      include: { node: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.announcement.findMany({
      where: { publishedAt: { not: null } },
      orderBy: [{ pinned: "desc" }, { publishedAt: "desc" }],
      take: 5,
    }),
    prisma.notification.findMany({
      where: { OR: [{ userId: user.id }, { userId: null }] },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.activityLog.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
    prisma.supportTicket.count({ where: { userId: user.id, status: { not: "CLOSED" } } }),
  ]);

  const online = servers.filter((s) => s.status === "ONLINE").length;
  const offline = servers.filter((s) => s.status === "OFFLINE" || s.status === "CRASHED").length;
  const totalRam = servers.reduce((a, s) => a + s.memoryMb, 0);
  const totalDisk = servers.reduce((a, s) => a + s.diskMb, 0);

  return (
    <div>
      <PageHeader title={`Welcome back, ${user.username}`} description="Overview of your hosting account" />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <div className="text-sm text-muted">Total servers</div>
          <div className="mt-1 text-3xl font-bold">{servers.length}</div>
        </Card>
        <Card>
          <div className="text-sm text-muted">Online</div>
          <div className="mt-1 text-3xl font-bold text-emerald-500">{online}</div>
        </Card>
        <Card>
          <div className="text-sm text-muted">Offline / crashed</div>
          <div className="mt-1 text-3xl font-bold text-slate-400">{offline}</div>
        </Card>
        <Card>
          <div className="text-sm text-muted">Allocated resources</div>
          <div className="mt-1 text-lg font-bold">
            {(totalRam / 1024).toFixed(1)} GiB RAM · {(totalDisk / 1024).toFixed(1)} GiB disk
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-semibold">Your servers</h2>
              <Link href="/servers" className="text-sm text-accent hover:underline inline-flex items-center gap-1">
                View all <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            {servers.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted">
                <Server className="mx-auto mb-2 h-8 w-8 opacity-40" />
                No servers yet. Create your first one to get started.
              </div>
            ) : (
              <div className="space-y-2">
                {servers.slice(0, 5).map((s) => (
                  <Link
                    key={s.id}
                    href={`/servers/${s.id}`}
                    className="flex items-center justify-between rounded-lg border border-border px-4 py-3 hover:bg-border/30 transition-colors"
                  >
                    <div>
                      <div className="font-medium text-sm">{s.name}</div>
                      <div className="text-xs text-muted">
                        {s.node?.name ?? "Unassigned"} · {(s.memoryMb / 1024).toFixed(1)} GiB RAM
                      </div>
                    </div>
                    <ServerStatusBadge status={s.status} />
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <h2 className="mb-4 font-semibold">Recent activity</h2>
            {recentActivity.length === 0 ? (
              <p className="text-sm text-muted">No activity recorded yet.</p>
            ) : (
              <ul className="space-y-2">
                {recentActivity.map((a) => (
                  <li key={a.id} className="flex items-baseline justify-between gap-4 text-sm">
                    <span>{a.message}</span>
                    <span className="shrink-0 text-xs text-muted">{formatDate(a.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <h2 className="mb-3 font-semibold">Announcements</h2>
            {announcements.length === 0 ? (
              <p className="text-sm text-muted">Nothing new.</p>
            ) : (
              <ul className="space-y-3">
                {announcements.map((a) => (
                  <li key={a.id} className="border-b border-border pb-3 last:border-0 last:pb-0">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      {a.pinned && <span className="text-xs text-accent">Pinned</span>}
                      {a.title}
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-muted">{a.body}</p>
                    <div className="mt-1 text-xs text-muted">{formatDate(a.publishedAt)}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <h2 className="mb-3 font-semibold">Notifications</h2>
            {notifications.length === 0 ? (
              <p className="text-sm text-muted">You&rsquo;re all caught up.</p>
            ) : (
              <ul className="space-y-2">
                {notifications.map((n) => (
                  <li key={n.id} className="text-sm">
                    <div className="font-medium">{n.title}</div>
                    {n.body && <div className="text-xs text-muted">{n.body}</div>}
                  </li>
                ))}
              </ul>
            )}
            {openTickets > 0 && (
              <Link href="/support" className="mt-3 inline-block text-xs text-accent hover:underline">
                {openTickets} open support ticket{openTickets === 1 ? "" : "s"}
              </Link>
            )}
          </Card>

          <Card>
            <h2 className="mb-3 font-semibold">Network status</h2>
            <a
              href={process.env.NEXT_PUBLIC_STATUS_URL ?? "/status"}
              {...(process.env.NEXT_PUBLIC_STATUS_URL ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className="text-sm text-accent hover:underline"
            >
              View live status →
            </a>
          </Card>
        </div>
      </div>
    </div>
  );
}
