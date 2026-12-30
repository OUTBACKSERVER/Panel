export const instant = false;

import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listPlugins } from "@/lib/plugins";
import { PageHeader, Card, Badge, btnSecondary } from "@/components/ui";
import { PluginToggle } from "@/components/plugin-toggle";
import { Puzzle, Clock } from "lucide-react";

export default async function AdminPluginsPage() {
  await requireRole("ADMIN");
  const plugins = listPlugins();
  const authorIds = [...new Set(plugins.map((p) => p.authorId).filter((x): x is string => !!x))];
  const authors = authorIds.length
    ? await prisma.user.findMany({ where: { id: { in: authorIds } }, select: { id: true, username: true } })
    : [];
  const authorName = new Map(authors.map((a) => [a.id, a.username]));

  return (
    <div>
      <PageHeader
        title="Plugins"
        description="Installed plugins run sandboxed with only their declared permissions"
      >
        <a href="/admin/plugins/marketplace" className={btnSecondary}>
          Marketplace
        </a>
      </PageHeader>
      {plugins.length === 0 ? (
        <Card className="py-16 text-center">
          <Puzzle className="mx-auto mb-3 h-10 w-10 text-muted/50" />
          <p className="font-medium">No plugins installed</p>
          <p className="mt-1 text-sm text-muted">
            Generate one in Plugin Studio, unzip it into <code>plugins/</code>, and restart the panel.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {plugins.map((p) => (
            <Card key={p.dir} className="flex flex-wrap items-center gap-4">
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {p.name} <span className="text-xs text-muted">v{p.version}</span>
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
              <PluginToggle dir={p.dir} enabled={p.enabled} />
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
