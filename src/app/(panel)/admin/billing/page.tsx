export const instant = false;

import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Card, PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/utils";
import { SubscriptionActions, PaymentStatusButtons, GrantCreditsForm } from "@/components/billing-actions";


export default async function AdminBillingPage() {
  const user = await requireRole("ADMIN");
  void user;

  const [products, subscriptions, payments, creditTx, allUsers] = await Promise.all([
    prisma.product.findMany({ orderBy: { priceCents: "asc" } }),
    prisma.subscription.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { product: { select: { name: true } } },
    }),
    prisma.payment.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.creditTransaction.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.user.findMany({ select: { id: true, username: true, email: true }, orderBy: { username: "asc" }, take: 500 }),
  ]);
  const userIds = [...new Set([...subscriptions.map((s) => s.userId), ...payments.map((p) => p.userId).filter(Boolean), ...creditTx.map((t) => t.userId)])] as string[];
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, username: true } });
  const userMap = new Map(users.map((u) => [u.id, u.username]));
  const creditUserMap = new Map(allUsers.map((u) => [u.id, `${u.username} · ${u.email}`]));

  return (
    <div>
      <PageHeader title="Billing" description="Products, subscriptions, credits and payment records" />

      <Card className="mb-6">
        <h2 className="mb-1 font-semibold">Grant credits</h2>
        <p className="mb-4 text-xs text-muted">Credits are spent automatically at checkout on the website when they cover the full price.</p>
        <GrantCreditsForm users={allUsers.map((u) => ({ id: u.id, label: `${u.username} · ${u.email}` }))} />
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 font-semibold">Products ({products.length})</h2>
          {products.length === 0 ? (
            <p className="text-sm text-muted">No products defined yet. Products are managed via the website app / API.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {products.map((p) => (
                <li key={p.id} className="flex justify-between">
                  <span>{p.name} <span className="text-muted">· {(p.memoryMb / 1024).toFixed(1)}G RAM · {p.maxServers} server(s)</span></span>
                  <span>${(p.priceCents / 100).toFixed(2)}/{p.interval}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h2 className="mb-4 font-semibold">Subscriptions</h2>
          {subscriptions.length === 0 ? (
            <p className="text-sm text-muted">No subscriptions.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {subscriptions.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3">
                  <span>
                    {s.product.name} <span className="text-muted">· {userMap.get(s.userId) ?? s.userId.slice(0, 8)} · {s.status}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="text-xs text-muted">{formatDate(s.createdAt)}</span>
                    <SubscriptionActions id={s.id} status={s.status} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="lg:col-span-2 overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th className="px-5 py-3 font-medium">Amount</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Provider</th>
                <th className="px-5 py-3 font-medium">Reference</th>
                <th className="px-5 py-3 font-medium">Customer</th>
                <th className="px-5 py-3 font-medium">Date</th>
                <th className="px-5 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id} className="border-b border-border last:border-0">
                  <td className="px-5 py-3">{(p.amountCents / 100).toFixed(2)} {p.currency}{p.memo ? <div className="text-xs text-muted">{p.memo}</div> : null}</td>
                  <td className="px-5 py-3 capitalize">{p.status}</td>
                  <td className="px-5 py-3 text-muted">{p.provider || "—"}</td>
                  <td className="px-5 py-3 font-mono text-xs text-muted">{p.reference ?? "—"}</td>
                  <td className="px-5 py-3 text-muted">{p.userId ? userMap.get(p.userId) ?? "—" : "guest"}</td>
                  <td className="px-5 py-3 text-muted">{formatDate(p.createdAt)}</td>
                  <td className="px-5 py-3"><PaymentStatusButtons id={p.id} status={p.status} /></td>
                </tr>
              ))}
              {payments.length === 0 && (
                <tr><td colSpan={6} className="px-5 py-8 text-center text-muted">No payments recorded.</td></tr>
              )}
            </tbody>
          </table>
        </Card>

        <Card className="lg:col-span-2 overflow-x-auto p-0">
          <h2 className="px-5 pt-5 font-semibold">Credit transactions</h2>
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th className="px-5 py-3 font-medium">Customer</th>
                <th className="px-5 py-3 font-medium">Amount</th>
                <th className="px-5 py-3 font-medium">Reason</th>
                <th className="px-5 py-3 font-medium">Date</th>
              </tr>
            </thead>
            <tbody>
              {creditTx.map((t) => (
                <tr key={t.id} className="border-b border-border last:border-0">
                  <td className="px-5 py-3 text-muted">{creditUserMap.get(t.userId) ?? t.userId.slice(0, 8)}</td>
                  <td className={`px-5 py-3 font-medium ${t.amountCents >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"}`}>
                    {t.amountCents >= 0 ? "+" : ""}${(t.amountCents / 100).toFixed(2)}
                  </td>
                  <td className="px-5 py-3 text-muted">{t.reason || "—"}</td>
                  <td className="px-5 py-3 text-muted">{formatDate(t.createdAt)}</td>
                </tr>
              ))}
              {creditTx.length === 0 && (
                <tr><td colSpan={4} className="px-5 py-8 text-center text-muted">No credit transactions.</td></tr>
              )}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
