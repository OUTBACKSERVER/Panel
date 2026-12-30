export {};
process.loadEnvFile?.();
async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const game = await prisma.game.findUnique({ where: { slug: "minecraft-java-edition" }, include: { versions: { orderBy: { sortOrder: "asc" } } } });
  console.log(game?.name, game?.id);
  for (const v of game?.versions ?? []) console.log(JSON.stringify(v));
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
