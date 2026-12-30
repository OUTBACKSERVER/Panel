export {};
process.loadEnvFile?.();
async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const games = await prisma.game.findMany({ include: { versions: true } });
  for (const g of games) {
    console.log(g.slug, "|", g.name, "| versions:", g.versions.map(v => v.label + (v.edition ? "(" + v.edition + ")" : "")).join(", "));
  }
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
