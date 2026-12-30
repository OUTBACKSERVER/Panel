export const instant = false;

import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Card, PageHeader } from "@/components/ui";
import { AnnouncementForm } from "@/components/admin-announcement-form";
import { formatDate } from "@/lib/utils";


export default async function AdminAnnouncementsPage() {
  const user = await requireRole("ADMIN");
  void user;

  const announcements = await prisma.announcement.findMany({ orderBy: [{ pinned: "desc" }, { createdAt: "desc" }], take: 50 });

  return (
    <div>
      <PageHeader title="Announcements" description="Publish news and notices to customer dashboards" />
      <Card className="mb-6">
        <h2 className="mb-4 font-semibold">New announcement</h2>
        <AnnouncementForm />
      </Card>
      <div className="space-y-3">
        {announcements.map((a) => (
          <Card key={a.id}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="font-medium">
                  {a.pinned && <span className="mr-2 rounded bg-accent/15 px-1.5 py-0.5 text-xs text-accent">Pinned</span>}
                  {a.title}
                </div>
                <p className="mt-1 text-sm text-muted">{a.body}</p>
              </div>
              <div className="shrink-0 text-right text-xs text-muted">
                <div>{a.publishedAt ? `Published ${formatDate(a.publishedAt)}` : "Draft"}</div>
                {a.scheduledAt && <div>Scheduled {formatDate(a.scheduledAt)}</div>}
              </div>
            </div>
          </Card>
        ))}
        {announcements.length === 0 && <Card className="py-12 text-center text-sm text-muted">No announcements yet.</Card>}
      </div>
    </div>
  );
}
