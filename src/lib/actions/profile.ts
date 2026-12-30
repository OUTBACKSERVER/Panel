"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession, audit, hashPassword, verifyPassword } from "@/lib/auth";

export type ProfileResult = { ok: boolean; error?: string };

const passwordSchema = z.object({
  current: z.string().min(1),
  next: z.string().min(8).max(128),
});

export async function changePassword(_prev: ProfileResult | null, formData: FormData): Promise<ProfileResult> {
  const ctx = await getSession();
  if (!ctx) return { ok: false, error: "Not authenticated" };

  const parsed = passwordSchema.safeParse({
    current: formData.get("current"),
    next: formData.get("next"),
  });
  if (!parsed.success) return { ok: false, error: "New password must be at least 8 characters" };
  if (!(await verifyPassword(ctx.user.passwordHash, parsed.data.current))) {
    return { ok: false, error: "Current password is incorrect" };
  }

  await prisma.user.update({
    where: { id: ctx.user.id },
    data: { passwordHash: await hashPassword(parsed.data.next) },
  });
  // Revoke all other sessions after a password change.
  await prisma.session.updateMany({
    where: { userId: ctx.user.id, revokedAt: null, id: { not: ctx.session.id } },
    data: { revokedAt: new Date() },
  });
  const h = await headers();
  await audit(ctx.user.id, "user.password_change", "user", ctx.user.id, undefined, h.get("x-forwarded-for") ?? undefined);
  revalidatePath("/profile");
  return { ok: true };
}

export async function updateTheme(theme: string) {
  const ctx = await getSession();
  if (!ctx) return { ok: false };
  if (!["light", "dark", "system"].includes(theme)) return { ok: false };
  await prisma.user.update({ where: { id: ctx.user.id }, data: { theme } });
  await prisma.userPreference.upsert({
    where: { userId: ctx.user.id },
    create: { userId: ctx.user.id, theme },
    update: { theme },
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function revokeSession(sessionId: string) {
  const ctx = await getSession();
  if (!ctx) return { ok: false };
  await prisma.session.updateMany({
    where: { id: sessionId, userId: ctx.user.id },
    data: { revokedAt: new Date() },
  });
  revalidatePath("/profile");
  return { ok: true };
}

export async function revokeOtherSessions() {
  const ctx = await getSession();
  if (!ctx) return { ok: false };
  await prisma.session.updateMany({
    where: { userId: ctx.user.id, revokedAt: null, id: { not: ctx.session.id } },
    data: { revokedAt: new Date() },
  });
  revalidatePath("/profile");
  return { ok: true };
}
