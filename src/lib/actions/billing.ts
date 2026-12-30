"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { requireRole, audit } from "@/lib/auth";

export type BillingResult = { ok: boolean; error?: string };

async function ip() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? undefined;
}

export async function activateSubscription(subscriptionId: string): Promise<BillingResult> {
  const admin = await requireRole("ADMIN");
  const sub = await prisma.subscription.findUnique({ where: { id: subscriptionId }, include: { product: true } });
  if (!sub) return { ok: false, error: "Subscription not found." };
  if (sub.status === "active") return { ok: false, error: "Already active." };

  const renewsAt = new Date();
  renewsAt.setMonth(renewsAt.getMonth() + (sub.product.interval === "year" ? 12 : 1));
  await prisma.subscription.update({
    where: { id: sub.id },
    data: { status: "active", renewsAt },
  });
  await audit(admin.id, "admin.billing.activate_subscription", "subscription", sub.id, { userId: sub.userId, product: sub.product.name }, await ip());
  revalidatePath("/admin/billing");
  return { ok: true };
}

export async function cancelSubscription(subscriptionId: string): Promise<BillingResult> {
  const admin = await requireRole("ADMIN");
  await prisma.subscription.update({ where: { id: subscriptionId }, data: { status: "cancelled" } });
  await audit(admin.id, "admin.billing.cancel_subscription", "subscription", subscriptionId, undefined, await ip());
  revalidatePath("/admin/billing");
  return { ok: true };
}

export async function setPaymentStatus(paymentId: string, status: "paid" | "failed" | "refunded"): Promise<BillingResult> {
  const admin = await requireRole("ADMIN");
  if (!["paid", "failed", "refunded"].includes(status)) return { ok: false, error: "Invalid status." };
  await prisma.payment.update({ where: { id: paymentId }, data: { status } });
  // Manual payment marked paid → release any linked pending order for provisioning.
  if (status === "paid") {
    await prisma.order.updateMany({
      where: { paymentId, status: "PENDING_PAYMENT" },
      data: { status: "PAID" },
    });
  }
  await audit(admin.id, "admin.billing.payment_status", "payment", paymentId, { status }, await ip());
  revalidatePath("/admin/billing");
  return { ok: true };
}

export async function grantCredits(userId: string, amountCents: number, reason: string): Promise<BillingResult> {
  const admin = await requireRole("ADMIN");
  if (!Number.isInteger(amountCents) || amountCents === 0) return { ok: false, error: "Amount must be a non-zero whole number of cents." };
  if (amountCents < -500_000) return { ok: false, error: "Cannot deduct more than $5,000 at once." };
  const target = await prisma.user.findUnique({ where: { id: userId }, select: { creditsCents: true } });
  if (!target) return { ok: false, error: "User not found." };
  if (target.creditsCents + amountCents < 0) return { ok: false, error: "That would make the balance negative." };

  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { creditsCents: { increment: amountCents } } }),
    prisma.creditTransaction.create({
      data: { userId, amountCents, reason: `Admin grant by ${admin.username}: ${reason}`.slice(0, 200) },
    }),
  ]);
  await audit(admin.id, "admin.billing.grant_credits", "user", userId, { amountCents, reason }, await ip());
  revalidatePath("/admin/billing");
  revalidatePath("/billing");
  return { ok: true };
}
