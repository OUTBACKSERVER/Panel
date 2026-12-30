export {};
process.loadEnvFile?.();
async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const r = await prisma.order.updateMany({
    where: { status: "FAILED", error: "401: unauthorized" },
    data: { status: "PAID", error: "" },
  });
  console.log("reset", r.count, "orders to PAID");
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
