export const instant = false;

import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader, Card } from "@/components/ui";
import { formatDate } from "@/lib/utils";
import { Wallet, ArrowUpRight, ArrowDownLeft } from "lucide-react";

const subStatus: Record<string, string> = {
  pending_payment: "Awaiting payment",
  active: "Active",
  cancelled: "Cancelled",
  past_due: "Past due",
};

export default async function BillingPage() {
  const user = await requireUser();

  const [balance, subscriptions, payments, creditTx] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.id }, select: { creditsCents: true } }),
    prisma.subscription.findMany({
      where: { userId: user.id },
      include: { product: { select: { name: true, interval: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.payment.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.creditTransaction.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);

  return (
    <div>
      <PageHeader title="Billing" description="Your balance, subscriptions and payment history" />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <div className="flex items-center gap-2 text-sm text-muted"><Wallet className="h-4 w-4" /> Credit balance</div>
          <div className="mt-2 text-2xl font-semibold">${((balance?.creditsCents ?? 0) / 100).toFixed(2)}</div>
          <p className="mt-1 text-xs text-muted">Applied automatically at checkout on the website.</p>
        </Card>
        <Card>
          <div className="text-sm text-muted">Active subscriptions</div>
          <div className="mt-2 text-2xl font-semibold">{subscriptions.filter((s) => s.status === "active").length}</div>
        </Card>
        <Card>
          <div className="text-sm text-muted">Payments</div>
          <div className="mt-2 text-2xl font-semibold">{payments.length}</div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 font-semibold">Subscriptions</h2>
          {subscriptions.length === 0 ? (
            <p className="text-sm text-muted">
              No subscriptions yet — <a href={`${process.env.NEXT_PUBLIC_WEBSITE_URL ?? "http://localhost:3001"}/shop`} className="text-accent hover:underline">visit the shop</a>.
            </p>
          ) : (
            <ul className="space-y-3">
              {subscriptions.map((s) => (
                <li key={s.id} className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
                  <div>
                    <div className="text-sm font-medium">{s.product.name}</div>
                    <div className="text-xs text-muted">
                      {s.renewsAt ? `Renews ${formatDate(s.renewsAt)}` : `Created ${formatDate(s.createdAt)}`}
                    </div>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${s.status === "active" ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-amber-500/15 text-amber-600 dark:text-amber-400"}`}>
                    {subStatus[s.status] ?? s.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-6">
          <Card>
            <h2 className="mb-4 font-semibold">Credit history</h2>
            {creditTx.length === 0 ? (
              <p className="text-sm text-muted">No credit transactions yet.</p>
            ) : (
              <ul className="space-y-2">
                {creditTx.map((t) => (
                  <li key={t.id} className="flex items-center gap-3 text-sm">
                    {t.amountCents >= 0 ? (
                      <ArrowDownLeft className="h-4 w-4 shrink-0 text-emerald-500" />
                    ) : (
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-red-500" />
                    )}
                    <span className="min-w-0 flex-1 truncate text-muted">{t.reason || "Credit"}</span>
                    <span className={`font-medium ${t.amountCents >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"}`}>
                      {t.amountCents >= 0 ? "+" : ""}${(t.amountCents / 100).toFixed(2)}
                    </span>
                    <span className="text-xs text-muted">{formatDate(t.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <h2 className="mb-4 font-semibold">Payments</h2>
            {payments.length === 0 ? (
              <p className="text-sm text-muted">No payments yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {payments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between">
                    <span>${(p.amountCents / 100).toFixed(2)} {p.currency}</span>
                    <span className="text-xs text-muted capitalize">{p.provider || "manual"} · {p.status}</span>
                    <span className="text-xs text-muted">{formatDate(p.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
