export const instant = false;

import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Card, PageHeader, btnPrimary } from "@/components/ui";
import { TicketStatusBadge, PriorityBadge, CategoryBadge } from "@/components/badges";
import { NewTicketForm } from "@/components/new-ticket-form";
import { formatDate } from "@/lib/utils";
import { LifeBuoy, Plus } from "lucide-react";


export default async function SupportPage() {
  const user = await requireUser();
  const isStaff = user.role !== "USER";

  const tickets = await prisma.supportTicket.findMany({
    where: isStaff ? {} : { userId: user.id },
    include: {
      user: { select: { username: true } },
      assignee: { select: { username: true } },
      _count: { select: { messages: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 100,
  });

  return (
    <div>
      <PageHeader title="Support" description="Get help from the OutbackServers team">
        {!isStaff && (
          <details className="group relative">
            <summary className={`${btnPrimary} cursor-pointer list-none`}>
              <Plus className="h-4 w-4" /> New ticket
            </summary>
            <div className="absolute right-0 z-20 mt-2 w-96 max-w-[90vw] rounded-xl border border-border bg-card p-5 shadow-xl">
              <NewTicketForm />
            </div>
          </details>
        )}
      </PageHeader>

      {tickets.length === 0 ? (
        <Card className="py-16 text-center">
          <LifeBuoy className="mx-auto mb-3 h-10 w-10 text-muted/50" />
          <p className="text-muted">No support tickets yet.</p>
        </Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th className="px-5 py-3 font-medium">Subject</th>
                {isStaff && <th className="px-5 py-3 font-medium">Customer</th>}
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Priority</th>
                <th className="px-5 py-3 font-medium">Replies</th>
                <th className="px-5 py-3 font-medium">Updated</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((t) => (
                <tr key={t.id} className="border-b border-border last:border-0 hover:bg-border/20">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <Link href={`/support/${t.id}`} className="font-medium hover:text-accent">
                        {t.subject}
                      </Link>
                      <CategoryBadge category={t.category} />
                    </div>
                  </td>
                  {isStaff && <td className="px-5 py-3 text-muted">{t.user.username}</td>}
                  <td className="px-5 py-3"><TicketStatusBadge status={t.status} /></td>
                  <td className="px-5 py-3"><PriorityBadge priority={t.priority} /></td>
                  <td className="px-5 py-3 text-muted">{t._count.messages}</td>
                  <td className="px-5 py-3 text-muted">{formatDate(t.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
