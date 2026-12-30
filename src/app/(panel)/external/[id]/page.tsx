export const instant = false;

import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { fetchExternalServerStatus, fetchExternalServerMetrics, fetchExternalConsole } from "@/lib/external";
import { ExternalServerManager } from "@/components/external-server-manager";
import type { LiveServer } from "@/lib/actions/external";

export default async function ExternalServerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const srv = await prisma.externalServer.findUnique({
    where: { id },
    include: { externalNode: true, user: { select: { username: true } } },
  });
  if (!srv) notFound();
  if (user.role === "USER" && srv.userId !== user.id) notFound();

  const agentId = srv.externalId || srv.uuid;
  const [status, metrics, consoleLog] = await Promise.all([
    fetchExternalServerStatus(srv.externalNode, agentId),
    fetchExternalServerMetrics(srv.externalNode, agentId),
    fetchExternalConsole(srv.externalNode, agentId),
  ]);
  if (status) await prisma.externalServer.update({ where: { id: srv.id }, data: { status } });

  const live: LiveServer = { status: status ?? srv.status, metrics: metrics as Record<string, unknown> | null, console: consoleLog };

  return (
    <ExternalServerManager
      serverId={srv.id}
      name={srv.name}
      owner={srv.user.username}
      nodeName={srv.externalNode.name}
      nodeKind={srv.externalNode.kind}
      agentId={agentId}
      initialLive={live}
    />
  );
}
