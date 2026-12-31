export const instant = false;

import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listPlugins, getPluginConfig } from "@/lib/plugins";
import { PageHeader, Card, Badge } from "@/components/ui";
import { PluginConfigForm } from "@/components/plugin-config-form";
import { ArrowLeft } from "lucide-react";

export default async function PluginConfigPage({ params }: { params: Promise<{ dir: string }> }) {
  await requireRole("ADMIN");
  const { dir } = await params;
  const plugin = listPlugins().find((p) => p.dir === dir);
  if (!plugin) notFound();

  const [config, games] = await Promise.all([
    Promise.resolve(getPluginConfig(dir)),
    prisma.game.findMany({
      where: { active: true },
      select: { slug: true, name: true },
      orderBy: { sortOrder: "asc" },
    }),
  ]);

  return (
    <div>
      <PageHeader
        title={`${plugin.name} — Config`}
        description={`v${plugin.version} · plugin id "${plugin.dir}" · each plugin has its own config, available to the plugin as ctx.config`}
      >
        <a href="/admin/plugins" className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Back to plugins
        </a>
      </PageHeader>

      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Badge>{plugin.enabled ? "Enabled" : "Disabled"}</Badge>
          {plugin.pending && <Badge>Pending approval</Badge>}
          <span className="text-xs text-muted">{plugin.description}</span>
        </div>
        <p className="mb-3 text-sm text-muted">
          Config is stored per-plugin in <code>plugins/.config.json</code> and passed to the plugin&apos;s{" "}
          <code>ctx.config</code> when it runs.
          {plugin.configFields.length === 0 &&
            " This plugin doesn't declare any settings, so edit the raw JSON below."}
        </p>
        <PluginConfigForm
          dir={plugin.dir}
          fields={plugin.configFields}
          savedConfig={config}
          games={games}
        />
      </Card>
    </div>
  );
}
