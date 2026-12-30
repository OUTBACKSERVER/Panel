export const instant = false;

import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Card, PageHeader } from "@/components/ui";
import { CreateNodeForm, NodeControls } from "@/components/admin-node-controls";
import { HealthBadge } from "@/components/badges";
import { effectiveNodeStatus } from "@/lib/node-status";


export default async function AdminNodesPage() {
  const user = await requireRole("ADMIN");
  void user;

  const nodes = await prisma.node.findMany({
    orderBy: { name: "asc" },
    include: {
      health: { orderBy: { recordedAt: "desc" }, take: 1 },
      _count: { select: { servers: true } },
    },
  });

  return (
    <div>
      <PageHeader title="Nodes" description="Hosting nodes running the OutbackServers Node Agent" />

      <Card className="mb-6">
        <h2 className="mb-4 font-semibold">Register node</h2>
        <CreateNodeForm />
        <p className="mt-3 text-xs text-muted">
          After creation, install the node agent with <code className="rounded bg-border/50 px-1">install-node.sh</code> and provide the generated secret.
        </p>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {nodes.map((n) => {
          const h = n.health[0];
          const eff = effectiveNodeStatus(n.lastSeenAt, n.status, n.maintenance);
          return (
            <Card key={n.id} className="h-full transition-colors hover:border-brand/50">
              <div className="flex items-start justify-between">
                <div>
                  <Link href={`/admin/nodes/${n.id}`} className="font-semibold hover:text-brand hover:underline">{n.name}</Link>
                  <div className="text-xs text-muted">{n.fqdn} · {n.location || "no location"}</div>
                </div>
                <HealthBadge status={eff.status} />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-border/30 py-2">
                  <div className="font-semibold">{h ? `${h.cpuPercent.toFixed(0)}%` : "—"}</div>
                  <div className="text-muted">CPU</div>
                </div>
                <div className="rounded-lg bg-border/30 py-2">
                  <div className="font-semibold">{h ? `${h.memPercent.toFixed(0)}%` : "—"}</div>
                  <div className="text-muted">RAM</div>
                </div>
                <div className="rounded-lg bg-border/30 py-2">
                  <div className="font-semibold">{h ? `${h.diskPercent.toFixed(0)}%` : "—"}</div>
                  <div className="text-muted">Disk</div>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-muted">
                <span>{n._count.servers} server{n._count.servers === 1 ? "" : "s"}</span>
                <Link href={`/admin/nodes/${n.id}`} className="text-brand hover:underline">Manage →</Link>
              </div>
              <div className="mt-3">
                <NodeControls nodeId={n.id} maintenance={n.maintenance} serverCount={n._count.servers} />
              </div>
            </Card>
          );
        })}
        {nodes.length === 0 && (
          <Card className="lg:col-span-2 py-12 text-center text-sm text-muted">
            No nodes registered yet. Add your first Ubuntu node above.
          </Card>
        )}
      </div>
    </div>
  );
}
