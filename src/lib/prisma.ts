import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { readFileSync } from "fs";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// TLS configuration for the database connection:
//  - DATABASE_CA_CERT_PATH: path to the Aiven project CA certificate (recommended,
//    download it from the Aiven console → project → CA certificate).
//  - PGSSL_INSECURE=true: disable certificate verification (development only).
function pgSsl() {
  if (process.env.DATABASE_CA_CERT_PATH) {
    return { ca: readFileSync(process.env.DATABASE_CA_CERT_PATH, "utf8"), rejectUnauthorized: true };
  }
  if (process.env.PGSSL_INSECURE === "true") {
    return { rejectUnauthorized: false };
  }
  return undefined; // use system trust store / sslmode from the connection string
}

function createClient() {
  const url = new URL(process.env.DATABASE_URL!);
  url.searchParams.delete("sslmode"); // TLS is controlled via the ssl option below
  const adapter = new PrismaPg({
    connectionString: url.toString(),
    ssl: pgSsl(),
    // Cap the pool — Aiven free-tier Postgres has a small connection limit and
    // several apps share it. Override with PG_POOL_MAX if needed.
    max: Number(process.env.PG_POOL_MAX ?? 5),
  });
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
