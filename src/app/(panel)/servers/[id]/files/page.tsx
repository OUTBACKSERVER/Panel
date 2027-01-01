import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canAccessServer } from "@/lib/server-access";
import { resolveServerGame } from "@/lib/server-game";
import { PageHeader } from "@/components/ui";
import { FileManager } from "@/components/file-manager";
import { ArrowLeft } from "lucide-react";

export const instant = false;

export default async function ServerFilesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();

  const server = await prisma.server.findUnique({
    where: { id },
    include: { node: { select: { name: true } } },
  });
  if (!server) notFound();
  if (!(await canAccessServer(user, server))) notFound();

  const game = await resolveServerGame(server);
  const isMinecraftJava = game.gameSlug === "minecraft-java";

  return (
    <div>
      <Link href={`/servers/${server.id}`} className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> {server.name}
      </Link>
      <PageHeader
        title="File manager"
        description={`${server.name} · ${server.node?.name ?? "no node"} · /server volume`}
      />
      {server.node ? (
        <FileManager serverId={server.id} worldUpload={isMinecraftJava} />
      ) : (
        <p className="text-sm text-muted">No node assigned — file manager unavailable.</p>
      )}
    </div>
  );
}
