export const instant = false;

import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listPlugins, listSubmissions } from "@/lib/plugins";
import { PageHeader, Card, Badge } from "@/components/ui";
import { PluginUploadForm } from "@/components/plugin-upload-form";
import { Puzzle, Clock } from "lucide-react";

export default async function MarketplacePage() {
  const user = await requireUser();
  const plugins = listPlugins();
  const mySubmissions = listSubmissions().filter((s) => s.authorId === user.id);

  const authorIds = [...new Set(plugins.map((p) => p.authorId).filter((x): x is string => !!x))];
  const authors = authorIds.length
    ? await prisma.user.findMany({ where: { id: { in: authorIds } }, select: { id: true, username: true } })
    : [];
  const authorName = new Map(authors.map((a) => [a.id, a.username]));

  return (
    <div>
      <PageHeader
        title="Plugin Marketplace"
        description="Upload a plugin zip — an admin reviews it before it goes live."
      />

      <Card className="mb-6">
        <PluginUploadForm />
      </Card>

      {mySubmissions.length > 0 && (
        <div className="mb-6">
          <h2 className="mb-3 text-sm font-medium text-muted">Your submissions</h2>
          <div className="space-y-3">
            {mySubmissions.map((s) => (
              <Card key={s.id} className="flex items-center gap-4">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">
                    {s.name} <span className="text-xs text-muted">v{s.version}</span>
                  </div>
                  <p className="mt-0.5 text-sm text-muted">{s.description || "No description"}</p>
                </div>
                <Badge className="shrink-0 gap-1"><Clock className="h-3 w-3" />Pending review</Badge>
              </Card>
            ))}
          </div>
        </div>
      )}

      <h2 className="mb-3 text-sm font-medium text-muted">Installed plugins</h2>
      {plugins.length === 0 ? (
        <Card className="py-16 text-center">
          <Puzzle className="mx-auto mb-3 h-10 w-10 text-muted/50" />
          <p className="font-medium">No plugins installed yet</p>
          <p className="mt-1 text-sm text-muted">Approved community plugins will appear here.</p>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {plugins.map((p) => {
            const author = p.authorId ? authorName.get(p.authorId) : null;
            return (
              <Card key={p.dir}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium">
                      {p.name} <span className="text-xs text-muted">v{p.version}</span>
                    </div>
                    <p className="mt-0.5 text-sm text-muted">{p.description || "No description"}</p>
                  </div>
                  {p.enabled ? (
                    <Badge className="shrink-0">Live</Badge>
                  ) : (
                    <Badge className="shrink-0">Disabled</Badge>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-1">
                  {p.permissions.map((perm) => (
                    <span key={perm} className="rounded bg-border/50 px-1.5 py-0.5 font-mono text-[10px] text-muted">{perm}</span>
                  ))}
                </div>
                <div className="mt-3 text-xs text-muted">
                  {p.uploaded ? `by ${author ?? "unknown"}` : "built-in"}
                  {p.nav.length > 0 && ` · adds ${p.nav.length} page${p.nav.length > 1 ? "s" : ""} to sidebar`}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
