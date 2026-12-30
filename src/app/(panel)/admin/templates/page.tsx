export const instant = false;

import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Card, PageHeader } from "@/components/ui";
import { CreateTemplateForm } from "@/components/admin-template-form";


export default async function AdminTemplatesPage() {
  const user = await requireRole("ADMIN");
  void user;

  const templates = await prisma.serverTemplate.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { servers: true } } },
  });

  return (
    <div>
      <PageHeader title="Server templates" description="Reusable images, startup commands and resource baselines" />

      <Card className="mb-6">
        <h2 className="mb-4 font-semibold">New template</h2>
        <CreateTemplateForm />
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {templates.map((t) => (
          <Card key={t.id}>
            <div className="flex items-start justify-between">
              <div>
                <div className="font-semibold">{t.name}</div>
                <div className="font-mono text-xs text-muted">{t.image}</div>
              </div>
              <span className="rounded-full bg-border/40 px-2 py-0.5 text-xs capitalize">{t.category}</span>
            </div>
            {t.description && <p className="mt-2 text-xs text-muted">{t.description}</p>}
            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded bg-border/30 py-1.5"><span className="font-semibold">{(t.minMemoryMb / 1024).toFixed(1)}G</span><div className="text-muted">min RAM</div></div>
              <div className="rounded bg-border/30 py-1.5"><span className="font-semibold">{t._count.servers}</span><div className="text-muted">servers</div></div>
              <div className="rounded bg-border/30 py-1.5"><span className="font-semibold">{t.slug}</span><div className="text-muted">slug</div></div>
            </div>
            {t.startupCommand && (
              <div className="mt-3 rounded bg-black/40 p-2 font-mono text-xs text-emerald-300 overflow-x-auto">{t.startupCommand}</div>
            )}
          </Card>
        ))}
        {templates.length === 0 && (
          <Card className="sm:col-span-2 lg:col-span-3 py-12 text-center text-sm text-muted">
            No templates yet. Create one above.
          </Card>
        )}
      </div>
    </div>
  );
}
