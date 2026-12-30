export {};
process.loadEnvFile?.();
async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const nodes = await prisma.node.findMany();
  for (const n of nodes) console.log(JSON.stringify({ id: n.id, name: n.name, fqdn: n.fqdn, scheme: n.scheme, secret: n.secret.slice(0, 12) + "…(" + n.secret.length + ")", status: n.status, lastSeenAt: n.lastSeenAt }));
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
