export const instant = false;

import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listPlugins, listSubmissions, readSubmissionCode } from "@/lib/plugins";
import { PageHeader, Card, Badge, btnSecondary } from "@/components/ui";
import { PluginToggle, PluginRemove } from "@/components/plugin-toggle";
import { SubmissionActions } from "@/components/submission-actions";
import { Puzzle, Clock, Store } from "lucide-react";

export default async function AdminPluginsPage() {
  await requireRole("ADMIN");
  const plugins = listPlugins();
  const submissions = listSubmissions();

  const authorIds = [
    ...new Set([...plugins.map((p) => p.authorId), ...submissions.map((s) => s.authorId)].filter((x): x is string => !!x)),
  ];
  const authors = authorIds.length
    ? await prisma.user.findMany({ where: { id: { in: authorIds } }, select: { id: true, username: true } })
    : [];
  const authorName = new Map(authors.map((a) => [a.id, a.username]));

  return (
    <div>
      <PageHeader
        title="Plugins"
        description="Review submissions, then enable approved plugins for the whole panel"
      >
        <a href="/admin/plugins/marketplace" className={btnSecondary}>
          <Store className="h-4 w-4" /> Marketplace
        </a>
      </PageHeader>

      {submissions.length > 0 && (
        <div className="mb-8">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-medium">
            <Clock className="h-4 w-4 text-muted" />
            Pending requests ({submissions.length})
          </h2>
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
        </div>
      )}

      <h2 className="mb-3 text-sm font-medium text-muted">Installed plugins</h2>
      {plugins.length === 0 ? (
        <Card className="py-16 text-center">
          <Puzzle className="mx-auto mb-3 h-10 w-10 text-muted/50" />
          <p className="font-medium">No plugins installed</p>
          <p className="mt-1 text-sm text-muted">
            Approve a submission above, or generate one in Plugin Studio and unzip it into <code>plugins/</code>.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {plugins.map((p) => (
            <Card key={p.dir} className="flex flex-wrap items-center gap-4">
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  <a href={`/admin/plugins/${p.dir}`} className="hover:text-brand hover:underline">
                    {p.name}
                  </a>{" "}
                  <span className="text-xs text-muted">v{p.version}</span>
                  {p.pending && (
                    <Badge className="ml-2 gap-1"><Clock className="h-3 w-3" />Pending approval</Badge>
                  )}
                  {p.uploaded && !p.pending && (
                    <Badge className="ml-2">Community · {p.authorId ? authorName.get(p.authorId) ?? "unknown" : "?"}</Badge>
                  )}
                </div>
                <p className="mt-0.5 text-sm text-muted">{p.description || "No description"}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {p.permissions.map((perm) => (
                    <span key={perm} className="rounded bg-border/50 px-1.5 py-0.5 font-mono text-[10px] text-muted">{perm}</span>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <PluginToggle dir={p.dir} enabled={p.enabled} />
                <PluginRemove dir={p.dir} name={p.name} />
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
