import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Card, PageHeader } from "@/components/ui";
import { AddNodeForm, NodeRowActions, LinkServerForm, UnlinkButton } from "@/components/external-node-forms";
import type { ExternalNodeKind } from "@/generated/prisma/client";

export async function ExternalNodesManager({ kind, title, description }: {
  kind: ExternalNodeKind;
  title: string;
  description: string;
}) {
  await requireRole("ADMIN");
  const [nodes, users] = await Promise.all([
    prisma.externalNode.findMany({
      where: { kind },
      orderBy: { createdAt: "asc" },
      include: { servers: { include: { user: { select: { username: true } } }, orderBy: { createdAt: "asc" } } },
    }),
    prisma.user.findMany({ select: { id: true, username: true, email: true }, orderBy: { username: "asc" }, take: 500 }),
  ]);

  const kindLabel = kind === "VPS" ? "VPS" : "Dedicated Servers";
  const statusDot = (s: string) =>
    s === "online" ? "bg-emerald-500" : s === "offline" ? "bg-red-500" : "bg-border";

  return (
    <div>
      <PageHeader title={title} description={description} />

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <Card>
          <h2 className="mb-1 font-semibold">Add {kindLabel} node</h2>
          <p className="mb-4 text-xs text-muted">
            Install the external node agent on the host, note its port and token, then register it here. These nodes are
            separate from the Docker game nodes and never appear on the status page.
          </p>
          <AddNodeForm kind={kind} />
        </Card>

        <div className="space-y-4">
          {nodes.length === 0 && (
            <Card><p className="text-sm text-muted">No {kindLabel.toLowerCase()} nodes yet — add one on the left.</p></Card>
          )}
          {nodes.map((n) => (
            <Card key={n.id}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 font-semibold">
                    <span className={`h-2.5 w-2.5 rounded-full ${statusDot(n.status)}`} />
                    {n.name}
                  </div>
                  <p className="mt-0.5 font-mono text-xs text-muted">{n.host}:{n.port} · token ••••{n.token.slice(-4)}</p>
                  <p className="text-xs text-muted">
                    {n.status === "online" ? "Online" : n.status === "offline" ? "Offline" : "Not tested"}
                    {n.lastSeenAt ? ` · last seen ${new Date(n.lastSeenAt).toLocaleString()}` : ""}
                  </p>
                </div>
                <NodeRowActions nodeId={n.id} />
              </div>

              <div className="mt-4 border-t border-border pt-4">
                <h3 className="mb-2 text-sm font-medium">Linked servers ({n.servers.length})</h3>
                {n.servers.length === 0 ? (
                  <p className="text-xs text-muted">No servers linked yet.</p>
                ) : (
                  <ul className="mb-3 space-y-1.5">
                    {n.servers.map((s) => (
                      <li key={s.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
                        <span>
                          {s.name} <span className="text-xs text-muted">→ {s.user.username}</span>
                          {s.externalId && <span className="ml-1 font-mono text-[10px] text-muted">#{s.externalId}</span>}
                        </span>
                        <span className="flex items-center gap-2">
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${s.status === "running" ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-border/60 text-muted"}`}>{s.status}</span>
                          <UnlinkButton serverId={s.id} />
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <LinkServerForm nodeId={n.id} users={users.map((u) => ({ id: u.id, label: `${u.username} · ${u.email}` }))} />
              </div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
