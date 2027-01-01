"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession, audit } from "@/lib/auth";
import type { TicketPriority, TicketStatus } from "@/generated/prisma/client";

export type TicketResult = { ok: boolean; error?: string };

async function ip() {
  const h = await headers();
  return h.get("x-forwarded-for") ?? undefined;
}

const TICKET_CATEGORIES = ["general", "billing", "refund", "technical", "account", "abuse", "other"] as const;

const createSchema = z.object({
  subject: z.string().min(4).max(200),
  body: z.string().min(10).max(10000),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
  category: z.enum(TICKET_CATEGORIES).default("general"),
});

export async function createTicket(_prev: TicketResult | null, formData: FormData): Promise<TicketResult> {
  const ctx = await getSession();
  if (!ctx) return { ok: false, error: "Not authenticated" };
  const { user } = ctx;

  const parsed = createSchema.safeParse({
    subject: formData.get("subject"),
    body: formData.get("body"),
    priority: formData.get("priority") || "NORMAL",
    category: formData.get("category") || "general",
  });
  if (!parsed.success) return { ok: false, error: "Subject (4+ chars) and message (10+ chars) required." };

  const ticket = await prisma.supportTicket.create({
    data: {
      userId: user.id,
      subject: parsed.data.subject,
      category: parsed.data.category,
      priority: parsed.data.priority,
      status: "OPEN",
      messages: {
        create: { authorId: user.id, isStaff: false, body: parsed.data.body },
      },
    },
  });

  // Notify all support staff so new tickets show up in their notifications.
  const staff = await prisma.user.findMany({
    where: { role: { in: ["ADMIN", "SUPPORT"] }, id: { not: user.id } },
    select: { id: true },
  });
  if (staff.length) {
    await prisma.notification.createMany({
      data: staff.map((s) => ({
        userId: s.id,
        title: "New support ticket",
        body: `${user.username} opened "${ticket.subject}" (${ticket.category}).`,
        type: "support",
      })),
    });
  }

  await audit(user.id, "ticket.create", "ticket", ticket.id, { subject: ticket.subject }, await ip());
  revalidatePath("/support");
  redirect(`/support/${ticket.id}`);
}

export async function replyToTicket(ticketId: string, _prev: TicketResult | null, formData: FormData): Promise<TicketResult> {
  const ctx = await getSession();
  if (!ctx) return { ok: false, error: "Not authenticated" };
  const { user } = ctx;

  const body = String(formData.get("body") ?? "").trim();
  if (body.length < 1 || body.length > 20000) return { ok: false, error: "Message required." };

  const ticket = await prisma.supportTicket.findUnique({ where: { id: ticketId } });
  if (!ticket) return { ok: false, error: "Ticket not found" };

  const isStaff = user.role !== "USER";
  if (!isStaff && ticket.userId !== user.id) return { ok: false, error: "Forbidden" };
  if (ticket.status === "CLOSED" && !isStaff) return { ok: false, error: "Ticket is closed" };

  await prisma.ticketMessage.create({
    data: { ticketId, authorId: user.id, isStaff, body },
  });

  // Customer reply reopens a waiting ticket; staff reply marks in progress.
  const nextStatus: TicketStatus = isStaff
    ? ticket.status === "CLOSED" ? "IN_PROGRESS" : ticket.status
    : ticket.status === "WAITING_CUSTOMER" ? "OPEN" : ticket.status;
  await prisma.supportTicket.update({ where: { id: ticketId }, data: { status: nextStatus, updatedAt: new Date() } });

  if (!isStaff) {
    await prisma.notification.create({
      data: {
        userId: ticket.userId,
        title: "Ticket updated",
        body: `New reply on "${ticket.subject}".`,
        type: "support",
      },
    });
  }

  await audit(user.id, "ticket.reply", "ticket", ticketId, undefined, await ip());
  revalidatePath(`/support/${ticketId}`);
  revalidatePath("/support");
  revalidatePath("/admin/support");
  return { ok: true };
}

export async function setTicketStatus(ticketId: string, status: TicketStatus, priority?: TicketPriority, assigneeId?: string) {
  const ctx = await getSession();
  if (!ctx || ctx.user.role === "USER") return { ok: false, error: "Forbidden" };

  await prisma.supportTicket.update({
    where: { id: ticketId },
    data: {
      status,
      ...(priority ? { priority } : {}),
      ...(assigneeId !== undefined ? { assigneeId: assigneeId || null } : {}),
    },
  });
  await audit(ctx.user.id, "ticket.update", "ticket", ticketId, { status, priority, assigneeId }, await ip());
  revalidatePath(`/support/${ticketId}`);
  revalidatePath("/admin/support");
  return { ok: true };
}

export async function closeTicket(ticketId: string) {
  const ctx = await getSession();
  if (!ctx) return { ok: false, error: "Not authenticated" };
  const ticket = await prisma.supportTicket.findUnique({ where: { id: ticketId } });
  if (!ticket) return { ok: false, error: "Ticket not found" };
  const isStaff = ctx.user.role !== "USER";
  if (!isStaff && ticket.userId !== ctx.user.id) return { ok: false, error: "Forbidden" };

  await prisma.supportTicket.update({ where: { id: ticketId }, data: { status: "CLOSED" } });
  await audit(ctx.user.id, "ticket.close", "ticket", ticketId, undefined, await ip());
  revalidatePath(`/support/${ticketId}`);
  revalidatePath("/support");
  revalidatePath("/admin/support");
  return { ok: true };
}
