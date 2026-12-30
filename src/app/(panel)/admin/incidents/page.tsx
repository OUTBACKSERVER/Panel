export const instant = false;

import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Card, PageHeader } from "@/components/ui";
import { IncidentForm, ResolveButton } from "@/components/admin-incident-controls";
import { HealthBadge } from "@/components/badges";
import { formatDate } from "@/lib/utils";


export default async function AdminIncidentsPage() {
  const user = await requireRole("ADMIN");
  void user;

  const [incidents, services] = await Promise.all([
    prisma.incident.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.serviceStatus.findMany({ select: { key: true, label: true } }),
  ]);
  const serviceName = new Map(services.map((s) => [s.key, s.label]));

  return (
    <div>
      <PageHeader title="Incidents" description="Service incidents shown on the public status page" />
      <Card className="mb-6">
        <h2 className="mb-4 font-semibold">Declare incident</h2>
        <IncidentForm serviceKeys={services} />
      </Card>
      <div className="space-y-3">
        {incidents.map((i) => (
          <Card key={i.id}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 font-medium">
                  {i.title}
                  <HealthBadge status={i.severity} />
                </div>
                <div className="mt-1 text-xs text-muted">
                  {i.status.replace(/_/g, " ").toLowerCase()} · opened {formatDate(i.createdAt)}
                  {i.resolvedAt && ` · resolved ${formatDate(i.resolvedAt)}`}
                </div>
                {Array.isArray(i.affected) && (i.affected as string[]).length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {(i.affected as string[]).map((k) => (
                      <span key={k} className="rounded bg-border/50 px-1.5 py-0.5 text-[10px] text-muted">
                        {serviceName.get(k) ?? k}
                      </span>
                    ))}
                  </div>
                )}
                {Array.isArray(i.updates) && (i.updates as { message?: string }[]).length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs text-muted">
                    {(i.updates as { at?: string; message?: string }[]).slice(-3).map((u, idx) => (
                      <li key={idx}>• {u.message}</li>
                    ))}
                  </ul>
                )}
              </div>
              {i.status !== "RESOLVED" && <ResolveButton incidentId={i.id} />}
            </div>
          </Card>
        ))}
        {incidents.length === 0 && <Card className="py-12 text-center text-sm text-muted">No incidents recorded.</Card>}
      </div>
    </div>
  );
}
