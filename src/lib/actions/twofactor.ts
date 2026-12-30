"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSession, audit, verifyPassword } from "@/lib/auth";
import { generateTotpSecret, buildOtpAuthUrl, verifyTotp, generateBackupCodes, hashBackupCode } from "@/lib/totp";

export type TwoFactorResult = { ok: boolean; error?: string; secret?: string; otpauthUrl?: string; backupCodes?: string[] };

export async function beginTwoFactorSetup(): Promise<TwoFactorResult> {
  const ctx = await getSession();
  if (!ctx) return { ok: false, error: "Not authenticated" };
  if (ctx.user.twoFactorEnabled) return { ok: false, error: "2FA is already enabled" };

  const secret = generateTotpSecret();
  // Store pending secret without enabling; overwritten on confirm or next setup.
  await prisma.user.update({ where: { id: ctx.user.id }, data: { totpSecret: secret } });
  return {
    ok: true,
    secret,
    otpauthUrl: buildOtpAuthUrl(secret, ctx.user.email),
  };
}

export async function confirmTwoFactor(_prev: TwoFactorResult | null, formData: FormData): Promise<TwoFactorResult> {
  const ctx = await getSession();
  if (!ctx) return { ok: false, error: "Not authenticated" };
  const token = String(formData.get("token") ?? "").trim();
  if (!token) return { ok: false, error: "Enter the 6-digit code" };

  const user = await prisma.user.findUnique({ where: { id: ctx.user.id } });
  if (!user?.totpSecret) return { ok: false, error: "Start setup first" };
  if (!verifyTotp(user.totpSecret, token)) return { ok: false, error: "Invalid code — check your authenticator and try again" };

  const codes = generateBackupCodes();
  await prisma.user.update({
    where: { id: ctx.user.id },
    data: { twoFactorEnabled: true, totpBackupCodes: codes.map(hashBackupCode) },
  });

  const h = await headers();
  await audit(ctx.user.id, "user.2fa.enable", "user", ctx.user.id, undefined, h.get("x-forwarded-for") ?? undefined);
  revalidatePath("/profile");
  return { ok: true, backupCodes: codes };
}

export async function disableTwoFactor(_prev: TwoFactorResult | null, formData: FormData): Promise<TwoFactorResult> {
  const ctx = await getSession();
  if (!ctx) return { ok: false, error: "Not authenticated" };

  const password = String(formData.get("password") ?? "");
  const token = String(formData.get("token") ?? "").trim();
  const user = await prisma.user.findUnique({ where: { id: ctx.user.id } });
  if (!user?.twoFactorEnabled) return { ok: false, error: "2FA is not enabled" };
  if (!(await verifyPassword(user.passwordHash, password))) return { ok: false, error: "Password is incorrect" };
  if (!token || !verifyTotp(user.totpSecret!, token)) return { ok: false, error: "Invalid authenticator code" };

  await prisma.user.update({
    where: { id: ctx.user.id },
    data: { twoFactorEnabled: false, totpSecret: null, totpBackupCodes: [] },
  });

  const h = await headers();
  await audit(ctx.user.id, "user.2fa.disable", "user", ctx.user.id, undefined, h.get("x-forwarded-for") ?? undefined);
  revalidatePath("/profile");
  return { ok: true };
}

export async function regenerateBackupCodes(password: string): Promise<TwoFactorResult> {
  const ctx = await getSession();
  if (!ctx) return { ok: false, error: "Not authenticated" };

  const user = await prisma.user.findUnique({ where: { id: ctx.user.id } });
  if (!user?.twoFactorEnabled) return { ok: false, error: "2FA is not enabled" };
  if (!(await verifyPassword(user.passwordHash, password))) return { ok: false, error: "Password is incorrect" };

  const codes = generateBackupCodes();
  await prisma.user.update({
    where: { id: ctx.user.id },
    data: { totpBackupCodes: codes.map(hashBackupCode) },
  });
  revalidatePath("/profile");
  return { ok: true, backupCodes: codes };
}
