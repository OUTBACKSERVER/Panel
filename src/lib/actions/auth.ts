"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword, verifyPassword, createSession, destroySession, audit } from "@/lib/auth";
import { ensureAdminUser } from "@/lib/bootstrap";

export type AuthResult = { ok: boolean; error?: string; totpRequired?: boolean };

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  totp: z.string().optional(),
});

export async function login(_prev: AuthResult | null, formData: FormData): Promise<AuthResult> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    totp: formData.get("totp") || undefined,
  });
  if (!parsed.success) return { ok: false, error: "Enter a valid email and password." };

  const hdrs = await headers();
  const ip = hdrs.get("x-forwarded-for");
  const userAgent = hdrs.get("user-agent");

  await ensureAdminUser();
  const user = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
  const ok = user ? await verifyPassword(user.passwordHash, parsed.data.password) : false;

  await prisma.loginHistory.create({
    data: { userId: user?.id, ip, userAgent, success: !!user && ok },
  });

  if (!user || !ok) return { ok: false, error: "Invalid email or password." };
  if (user.status !== "ACTIVE") return { ok: false, error: "This account is suspended." };

  // Second factor: TOTP code or one-time backup code.
  if (user.twoFactorEnabled) {
    const code = parsed.data.totp?.trim();
    if (!code) return { ok: false, error: "Two-factor code required", totpRequired: true };

    const { verifyTotp, hashBackupCode } = await import("@/lib/totp");
    let secondFactorOk = user.totpSecret ? verifyTotp(user.totpSecret, code) : false;

    if (!secondFactorOk && user.totpBackupCodes.length > 0) {
      const hashed = hashBackupCode(code);
      const idx = user.totpBackupCodes.indexOf(hashed);
      if (idx !== -1) {
        secondFactorOk = true;
        // Consume the backup code so it can't be reused.
        const remaining = [...user.totpBackupCodes];
        remaining.splice(idx, 1);
        await prisma.user.update({ where: { id: user.id }, data: { totpBackupCodes: remaining } });
      }
    }

    if (!secondFactorOk) {
      await prisma.loginHistory.create({
        data: { userId: user.id, ip, userAgent, success: false },
      });
      return { ok: false, error: "Invalid two-factor code", totpRequired: true };
    }
  }

  await createSession(user.id, ip ?? undefined, userAgent ?? undefined);
  await audit(user.id, "user.login", "user", user.id, undefined, ip ?? undefined);
  revalidatePath("/", "layout");
  redirect(user.role === "USER" ? "/dashboard" : "/admin");
}

export async function logout() {
  await destroySession();
  revalidatePath("/", "layout");
  redirect("/login");
}
