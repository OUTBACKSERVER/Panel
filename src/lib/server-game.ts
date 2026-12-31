import { prisma } from "@/lib/prisma";

export interface ResolvedServerGame {
  gameSlug: string | null;
  loader: string | null;
  version: string | null;
}

// Best-effort resolution of which Game/loader/version a server belongs to:
// 1. the order that provisioned it (authoritative),
// 2. edition/type/version hints in the server environment,
// 3. the game linked to its template.
export async function resolveServerGame(server: {
  id: string;
  templateId: string | null;
  environment: unknown;
}): Promise<ResolvedServerGame> {
  const order = await prisma.order.findFirst({
    where: { serverId: server.id },
    include: { game: { select: { slug: true } } },
    orderBy: { createdAt: "desc" },
  });
  const env = (server.environment ?? {}) as Record<string, string>;
  const orderConfig = (order?.config ?? {}) as Record<string, string>;
  const rawType = (env.TYPE ?? orderConfig.software ?? env.GAME_TYPE ?? "").toLowerCase();
  const loader = rawType || null;
  const version = env.VERSION ?? orderConfig.version ?? null;
  if (order?.game?.slug) return { gameSlug: order.game.slug, loader, version };

  const edition = (env.GAME_EDITION ?? env.EDITION ?? orderConfig.edition ?? "").toLowerCase();
  if (edition === "bedrock" || rawType.includes("bedrock")) return { gameSlug: "minecraft-bedrock", loader, version };
  if (edition === "java" || ["paper", "purpur", "spigot", "fabric", "forge", "neoforge", "quilt"].some((t) => rawType.includes(t))) {
    return { gameSlug: "minecraft-java", loader, version };
  }

  if (server.templateId) {
    const games = await prisma.game.findMany({
      where: { templateId: server.templateId, active: true },
      select: { slug: true },
      take: 2,
    });
    if (games.length >= 1) return { gameSlug: games[0].slug, loader, version };
  }
  return { gameSlug: null, loader, version };
}
