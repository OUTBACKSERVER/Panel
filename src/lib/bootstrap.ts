import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";

let ensured = false;

/**
 * Creates/updates the admin account from env vars on first use:
 *   ADMIN_USERNAME, ADMIN_EMAIL, ADMIN_PASSWORD
 * Idempotent — safe to call on every login attempt.
 */
export async function ensureAdminUser() {
  if (ensured) return;
  const username = process.env.ADMIN_USERNAME?.trim();
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !email || !password) {
    ensured = true;
    return;
  }
  try {
    const passwordHash = await hashPassword(password);
    await prisma.user.upsert({
      where: { username },
      update: {
        email,
        passwordHash,
        role: "ADMIN",
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
      },
      create: {
        username,
        email,
        passwordHash,
        role: "ADMIN",
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
      },
    });
    ensured = true;
  } catch (e) {
    // Don't break login if the bootstrap fails — retry on the next attempt.
    console.error("[bootstrap] admin ensure failed:", e);
  }
}
