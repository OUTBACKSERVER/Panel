export {};
import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { randomBytes } from "crypto";

async function main() {
  const url = new URL(process.env.DATABASE_URL!);
  url.searchParams.delete("sslmode");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.toString(), ssl: { rejectUnauthorized: false } }) });
  const admin = await prisma.user.findFirst({ where: { role: "ADMIN" } });
  if (!admin) throw new Error("no admin");
  const token = randomBytes(32).toString("hex");
  await prisma.session.create({ data: { token, userId: admin.id, expiresAt: new Date(Date.now() + 86400000) } });
  console.log(token);
  await prisma.$disconnect();
}
main();
