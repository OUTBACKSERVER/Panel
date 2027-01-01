export const instant = false;

import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Card, PageHeader } from "@/components/ui";
import { TicketStatusBadge, PriorityBadge, CategoryBadge } from "@/components/badges";
import { ReplyForm, TicketAdminControls } from "@/components/ticket-controls";
import { formatDate } from "@/lib/utils";
import { ArrowLeft } from "lucide-react";


export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const isStaff = user.role !== "USER";

  const ticket = await prisma.supportTicket.findUnique({
    where: { id },
    include: {
      user: { select: { username: true, email: true } },
      assignee: { select: { id: true, username: true } },
      messages: {
        orderBy: { createdAt: "asc" },
        include: { author: { select: { username: true } } },
      },
    },
  });
  if (!ticket) notFound();
  if (!isStaff && ticket.userId !== user.id) notFound();

  const staff = isStaff
    ? await prisma.user.findMany({
        where: { role: { in: ["SUPPORT", "ADMIN"] }, status: "ACTIVE" },
        select: { id: true, username: true },
        orderBy: { username: "asc" },
      })
    : [];

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/support" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> All tickets
      </Link>

      <PageHeader
        title={ticket.subject}
        description={`Opened by ${ticket.user.username} · ${formatDate(ticket.createdAt)}`}
      >
        <div className="flex items-center gap-2">
          <CategoryBadge category={ticket.category} />
          <TicketStatusBadge status={ticket.status} />
          <PriorityBadge priority={ticket.priority} />
        </div>
      </PageHeader>

      {isStaff && (
        <div className="mb-6">
          <TicketAdminControls
            ticketId={ticket.id}
            status={ticket.status}
            priority={ticket.priority}
            assigneeId={ticket.assigneeId}
            staff={staff}
          />
        </div>
      )}

      <div className="space-y-4">
        {ticket.messages.map((m) => {
          const mine = m.authorId === user.id;
          return (
            <Card key={m.id} className={m.isStaff ? "border-l-2 border-l-accent" : ""}>
              <div className="mb-2 flex items-center justify-between text-xs text-muted">
                <span className="font-medium text-foreground">
                  {m.author.username}
                  {m.isStaff && <span className="ml-2 rounded bg-accent/15 px-1.5 py-0.5 text-accent">Staff</span>}
                  {mine && <span className="ml-2 text-muted">(you)</span>}
                </span>
                <span>{formatDate(m.createdAt)}</span>
              </div>
              <p className="whitespace-pre-wrap text-sm">{m.body}</p>
            </Card>
          );
        })}
      </div>

      {ticket.status !== "CLOSED" || isStaff ? (
        <div className="mt-6">
          <ReplyForm ticketId={ticket.id} closed={ticket.status === "CLOSED" && !isStaff} />
        </div>
      ) : null}
    </div>
  );
}
