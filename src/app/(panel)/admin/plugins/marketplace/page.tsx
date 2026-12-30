export const instant = false;

import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listSubmissions, readSubmissionCode } from "@/lib/plugins";
import { PageHeader, Card, Badge } from "@/components/ui";
import { SubmissionActions } from "@/components/submission-actions";
import { Store, Clock } from "lucide-react";

export default async function AdminMarketplacePage() {
  await requireRole("ADMIN");
  const submissions = listSubmissions();

  const authorIds = [...new Set(submissions.map((s) => s.authorId))];
  const authors = authorIds.length
    ? await prisma.user.findMany({ where: { id: { in: authorIds } }, select: { id: true, username: true } })
    : [];
  const authorName = new Map(authors.map((a) => [a.id, a.username]));

  return (
    <div>
      <PageHeader
        title="Plugin Marketplace"
        description="Review plugins submitted by users. Approving installs and enables the plugin for everyone."
      />

      {submissions.length === 0 ? (
        <Card className="py-16 text-center">
          <Store className="mx-auto mb-3 h-10 w-10 text-muted/50" />
          <p className="font-medium">No pending submissions</p>
          <p className="mt-1 text-sm text-muted">User uploads from /plugins will appear here for review.</p>
        </Card>
      ) : (
        <div className="space-y-4">
          {submissions.map((s) => {
            const code = readSubmissionCode(s.id);
            return (
              <Card key={s.id}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">
                      {s.name} <span className="text-xs text-muted">v{s.version}</span>
                      <Badge className="ml-2 gap-1"><Clock className="h-3 w-3" />Pending</Badge>
                    </div>
                    <p className="mt-0.5 text-sm text-muted">{s.description || "No description"}</p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {s.permissions.map((perm) => (
                        <span key={perm} className="rounded bg-border/50 px-1.5 py-0.5 font-mono text-[10px] text-muted">{perm}</span>
                      ))}
                    </div>
                    <div className="mt-2 text-xs text-muted">
                      by {authorName.get(s.authorId) ?? "unknown"} · {new Date(s.createdAt).toLocaleString()}
                      {s.nav.length > 0 && ` · adds sidebar page(s): ${s.nav.map((n) => n.label).join(", ")}`}
                    </div>
                    {code && (
                      <details className="mt-3">
                        <summary className="cursor-pointer text-xs text-muted hover:text-foreground">View index.js</summary>
                        <pre className="mt-2 max-h-80 overflow-auto rounded-md border border-border bg-muted/30 p-3 text-xs">{code.code}</pre>
                      </details>
                    )}
                  </div>
                  <SubmissionActions id={s.id} />
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
