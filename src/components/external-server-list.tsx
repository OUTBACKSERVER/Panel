import { requireUser } from "@/lib/auth";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { PageHeader, Card } from "@/components/ui";
import { ExternalPowerButtons } from "@/components/external-node-forms";
import { refreshExternalServer } from "@/lib/actions/external";
import { formatDate } from "@/lib/utils";
import type { ExternalNodeKind } from "@/generated/prisma/client";
import { Server } from "lucide-react";

export async function ExternalServerList({ kind, title, description, emptyHint }: {
  kind: ExternalNodeKind;
  title: string;
  description: string;
  emptyHint: string;
}) {
  const user = await requireUser();
  const servers = await prisma.externalServer.findMany({
    where: { userId: user.id, externalNode: { kind } },
    include: { externalNode: { select: { name: true, kind: true } } },
    orderBy: { createdAt: "desc" },
  });

  // Refresh live status for each server (best-effort, short timeout per call).
  await Promise.all(servers.map((s) => refreshExternalServer(s.id).catch(() => {})));
  const fresh = await prisma.externalServer.findMany({
    where: { id: { in: servers.map((s) => s.id) } },
    include: { externalNode: { select: { name: true, kind: true } } },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div>
      <PageHeader title={title} description={description} />
      {fresh.length === 0 ? (
        <Card><p className="text-sm text-muted">{emptyHint}</p></Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {fresh.map((s) => (
            <Card key={s.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/15 text-accent"><Server className="h-5 w-5" /></div>
                  <div>
                    <div className="font-semibold">{s.name}</div>
                    <div className="text-xs text-muted">{s.externalNode.name}{s.externalId ? ` · #${s.externalId}` : ""}</div>
                  </div>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${s.status === "running" ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : s.status === "stopped" ? "bg-red-500/15 text-red-600 dark:text-red-400" : "bg-border/60 text-muted"}`}>
                  {s.status}
                </span>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-border pt-4">
                <span className="text-xs text-muted">Added {formatDate(s.createdAt)}</span>
                <ExternalPowerButtons serverId={s.id} status={s.status} />
              </div>
              <Link href={`/external/${s.id}`} className="mt-2 inline-block text-xs font-medium text-accent hover:underline">
                Manage →
              </Link>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
