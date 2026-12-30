"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { requireRole, audit } from "@/lib/auth";
import { provisionOrder, provisionExternalOrder } from "@/lib/provisioning";

export type OrderResult = { ok: boolean; error?: string };

/** Requeue a failed/cancelled order for provisioning (idempotent — worker guards on serverId). */
export async function retryOrder(orderId: string): Promise<OrderResult> {
  const admin = await requireRole("ADMIN");
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) return { ok: false, error: "Order not found." };
  if (order.serverId) return { ok: false, error: "Order already has a server." };
  if (!["FAILED", "PAID", "PROVISIONING"].includes(order.status)) {
    return { ok: false, error: `Cannot retry an order in status ${order.status}.` };
  }
  const h = await headers();
  await prisma.order.update({ where: { id: orderId }, data: { status: "PAID", error: "" } });
  await audit(admin.id, "admin.order.retry", "order", orderId, { previousStatus: order.status }, h.get("x-forwarded-for") ?? undefined);
  // Kick provisioning immediately rather than waiting for the next sweep.
  void provisionOrder(orderId);
  revalidatePath("/admin/orders");
  return { ok: true };
}

/** Assign a paid VPS/dedicated order to a specific external node and create
 *  the customer's server on it. */
export async function assignOrderToNode(orderId: string, nodeId: string): Promise<OrderResult> {
  const admin = await requireRole("ADMIN");
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { product: true } });
  if (!order) return { ok: false, error: "Order not found." };
  if (order.serverId || order.status === "PROVISIONED") return { ok: false, error: "Already provisioned." };
  if (!["PAID", "FAILED", "PROVISIONING"].includes(order.status)) {
    return { ok: false, error: `Cannot assign an order in status ${order.status}.` };
  }
  const kind = order.product.type === "vps" ? "VPS" : order.product.type === "dedicated" ? "DEDICATED" : null;
  if (!kind) return { ok: false, error: "Only VPS/dedicated orders can be assigned to external nodes." };
  const node = await prisma.externalNode.findUnique({ where: { id: nodeId } });
  if (!node || node.kind !== kind) return { ok: false, error: "Node not found or wrong type." };

  const h = await headers();
  await prisma.order.update({ where: { id: orderId }, data: { status: "PAID", error: "" } });
  await audit(admin.id, "admin.order.assign_node", "order", orderId, { nodeId, node: node.name }, h.get("x-forwarded-for") ?? undefined);
  const r = await provisionExternalOrder(orderId, kind, nodeId);
  revalidatePath("/admin/orders");
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

/** Mark an order provisioned manually — used for VPS plans fulfilled by hand. */
export async function markOrderProvisioned(orderId: string): Promise<OrderResult> {
  const admin = await requireRole("ADMIN");
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) return { ok: false, error: "Order not found." };
  if (order.status === "PROVISIONED" || order.serverId) return { ok: false, error: "Already provisioned." };
  if (!["PAID", "FAILED", "PENDING_PAYMENT", "PROVISIONING"].includes(order.status)) {
    return { ok: false, error: `Cannot mark an order in status ${order.status}.` };
  }
  await prisma.order.update({ where: { id: orderId }, data: { status: "PROVISIONED", error: "" } });
  const h = await headers();
  await audit(admin.id, "admin.order.mark_provisioned", "order", orderId, { manual: true }, h.get("x-forwarded-for") ?? undefined);
  revalidatePath("/admin/orders");
  return { ok: true };
}

export async function cancelOrder(orderId: string): Promise<OrderResult> {
  const admin = await requireRole("ADMIN");
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) return { ok: false, error: "Order not found." };
  if (order.status === "PROVISIONED" || order.serverId) {
    return { ok: false, error: "Order already provisioned — delete the server instead." };
  }
  await prisma.order.update({ where: { id: orderId }, data: { status: "CANCELLED" } });
  const h = await headers();
  await audit(admin.id, "admin.order.cancel", "order", orderId, undefined, h.get("x-forwarded-for") ?? undefined);
  revalidatePath("/admin/orders");
  return { ok: true };
}
