import { prisma } from "@/lib/prisma";

type Actor = { id: string; role: string };
type ServerRef = { id: string; userId: string };

/** Owner, staff, or an invited ServerSubuser may view/use the server. */
export async function canAccessServer(user: Actor, server: ServerRef): Promise<boolean> {
  if (user.role !== "USER") return true;
  if (server.userId === user.id) return true;
  const sub = await prisma.serverSubuser.findUnique({
    where: { serverId_userId: { serverId: server.id, userId: user.id } },
    select: { id: true },
  });
  return Boolean(sub);
}

/** Only the owner or staff — used for destructive/admin actions. */
export function isServerOwnerOrStaff(user: Actor, server: ServerRef): boolean {
  return user.role !== "USER" || server.userId === user.id;
}
