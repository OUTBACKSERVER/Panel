export const instant = false;

import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Card, PageHeader, btnPrimary } from "@/components/ui";
import { ServerStatusBadge } from "@/components/badges";
import { Plus, Server } from "lucide-react";


export default async function ServersPage() {
  const user = await requireUser();
  const isStaff = user.role !== "USER";

  const servers = await prisma.server.findMany({
    where: isStaff
      ? {}
      : { OR: [{ userId: user.id }, { subusers: { some: { userId: user.id } } }] },
    include: { node: true, user: { select: { username: true } } },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div>
      <PageHeader title={isStaff ? "All Servers" : "My Servers"} description={`${servers.length} server${servers.length === 1 ? "" : "s"}`}>
        {isStaff && (
          <Link href="/servers/new" className={btnPrimary}>
            <Plus className="h-4 w-4" /> Create server
          </Link>
        )}
      </PageHeader>

      {servers.length === 0 ? (
        <Card className="py-16 text-center">
          <Server className="mx-auto mb-3 h-10 w-10 text-muted/50" />
          <p className="text-muted">No servers yet.</p>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {servers.map((s) => (
            <Link
              key={s.id}
              href={`/servers/${s.id}`}
              className="rounded-xl border border-border bg-card p-5 hover:border-accent/50 transition-colors"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-semibold">{s.name}</div>
                  <div className="mt-0.5 text-xs text-muted">
                    {isStaff ? `${s.user.username} · ` : ""}
                    {s.node?.name ?? "Unassigned"}
                  </div>
                </div>
                <ServerStatusBadge status={s.status} />
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-border/30 py-2">
                  <div className="font-semibold">{(s.memoryMb / 1024).toFixed(1)}G</div>
                  <div className="text-muted">RAM</div>
                </div>
                <div className="rounded-lg bg-border/30 py-2">
                  <div className="font-semibold">{s.cpuPercent}%</div>
                  <div className="text-muted">CPU</div>
                </div>
                <div className="rounded-lg bg-border/30 py-2">
                  <div className="font-semibold">{(s.diskMb / 1024).toFixed(1)}G</div>
                  <div className="text-muted">Disk</div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
