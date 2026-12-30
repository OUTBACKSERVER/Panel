export {};
process.loadEnvFile?.();
const VERSIONS = ["1.20.1","1.20.2","1.20.3","1.20.4","1.20.5","1.20.6","1.21","1.21.1","1.21.2","1.21.3","1.21.4","1.21.5","1.21.6","1.21.7","1.21.8","1.21.9","1.21.10","1.21.11","26.1","26.1.1","26.1.2","26.2","26.3","26.4","26.4.1"];
async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const game = await prisma.game.findUnique({ where: { slug: "minecraft-java" } });
  if (!game) throw new Error("minecraft-java game not found");
  let created = 0, updated = 0;
  for (let i = 0; i < VERSIONS.length; i++) {
    const label = VERSIONS[i];
    const existing = await prisma.gameVersion.findFirst({ where: { gameId: game.id, label } });
    if (existing) {
      await prisma.gameVersion.update({ where: { id: existing.id }, data: { edition: "java", active: true, sortOrder: i } });
      updated++;
    } else {
      await prisma.gameVersion.create({ data: { gameId: game.id, label, edition: "java", active: true, sortOrder: i } });
      created++;
    }
  }
  console.log(`done — ${created} created, ${updated} updated (${VERSIONS.length} total)`);
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
