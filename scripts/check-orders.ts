export {};
process.loadEnvFile?.();
async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const orders = await prisma.order.findMany({
    orderBy: { createdAt: "desc" }, take: 6,
    include: { product: { select: { name: true, type: true } }, game: { select: { name: true } } },
  });
  for (const o of orders) console.log(JSON.stringify({ id: o.id, name: o.name, status: o.status, game: o.game?.name ?? null, product: o.product.name, type: o.product.type, serverId: o.serverId, error: o.error ?? "" }));
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
