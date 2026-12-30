export const instant = false;

import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Card, PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/utils";
import { OrderRowActions } from "@/components/order-actions";

const statusStyle: Record<string, string> = {
  PENDING_PAYMENT: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  PAID: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  PROVISIONING: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  PROVISIONED: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  FAILED: "bg-red-500/15 text-red-600 dark:text-red-400",
  CANCELLED: "bg-border/60 text-muted",
};

export default async function AdminOrdersPage() {
  await requireRole("ADMIN");
  const [orders, extNodes] = await Promise.all([
    prisma.order.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        user: { select: { username: true } },
        game: { select: { name: true } },
        product: { select: { name: true, type: true } },
        node: { select: { name: true } },
      },
    }),
    prisma.externalNode.findMany({
      select: { id: true, name: true, kind: true, region: true, status: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const nodeOptions = extNodes.map((n) => ({ id: n.id, name: n.name, region: n.region, status: n.status, kind: n.kind }));

  return (
    <div>
      <PageHeader title="Orders" description="Game orders provision automatically. Paid VPS/dedicated orders wait here — pick a node and hit Assign to create the customer's server." />
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted">
              <th className="px-5 py-3 font-medium">Customer</th>
              <th className="px-5 py-3 font-medium">Server</th>
              <th className="px-5 py-3 font-medium">Game / Plan</th>
              <th className="px-5 py-3 font-medium">Node</th>
              <th className="px-5 py-3 font-medium">Total</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium">Date</th>
              <th className="px-5 py-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id} className="border-b border-border last:border-0">
                <td className="px-5 py-3">{o.user.username}</td>
                <td className="px-5 py-3 font-medium">
                  {o.serverId ? (
                    <Link href={`/servers`} className="text-accent hover:underline">{o.name || "—"}</Link>
                  ) : (
                    o.name || "—"
                  )}
                  {o.error && <div className="max-w-48 truncate text-xs text-red-500" title={o.error}>{o.error}</div>}
                </td>
                <td className="px-5 py-3 text-muted">
                  {o.game?.name ?? "Standalone"} · {o.product.name}
                  <span className={`ml-1.5 rounded px-1.5 py-0.5 text-[10px] ${o.product.type === "vps" ? "bg-border/60 text-muted" : "bg-sky-500/15 text-sky-600 dark:text-sky-400"}`}>
                    {o.product.type === "dedicated" ? "dedicated" : o.product.type === "game" ? "game plan" : "VPS"}
                  </span>
                </td>
                <td className="px-5 py-3 text-muted">{o.node?.name ?? "—"}</td>
                <td className="px-5 py-3">${(o.totalCents / 100).toFixed(2)}</td>
                <td className="px-5 py-3">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${statusStyle[o.status] ?? "bg-border/60"}`}>
                    {o.status.replace("_", " ").toLowerCase()}
                  </span>
                </td>
                <td className="px-5 py-3 text-muted">{formatDate(o.createdAt)}</td>
                <td className="px-5 py-3">
                  <OrderRowActions
                    id={o.id}
                    status={o.status}
                    hasServer={Boolean(o.serverId)}
                    manual={o.product.type === "vps"}
                    nodeKind={o.product.type === "vps" ? "VPS" : o.product.type === "dedicated" ? "DEDICATED" : null}
                    nodes={nodeOptions.filter((n) => n.kind === (o.product.type === "vps" ? "VPS" : "DEDICATED"))}
                  />
                </td>
              </tr>
            ))}
            {orders.length === 0 && (
              <tr><td colSpan={8} className="px-5 py-8 text-center text-muted">No orders yet.</td></tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
