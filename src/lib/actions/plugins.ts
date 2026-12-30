"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { setPluginEnabled, approveSubmission, rejectSubmission } from "@/lib/plugins";
import { audit } from "@/lib/auth";
import { headers } from "next/headers";

export async function togglePlugin(dir: string, enabled: boolean) {
  const admin = await requireRole("ADMIN");
  if (!/^[a-zA-Z0-9_-]+$/.test(dir)) return { ok: false, error: "invalid plugin dir" };
  await setPluginEnabled(dir, enabled);
  const h = await headers();
  await audit(admin.id, enabled ? "admin.plugin.enable" : "admin.plugin.disable", "plugin", dir, undefined, h.get("x-forwarded-for") ?? undefined);
  revalidatePath("/admin/plugins");
  revalidatePath("/admin/plugins/marketplace");
  revalidatePath("/plugins");
  return { ok: true };
}

export async function approvePluginSubmission(id: string) {
  const admin = await requireRole("ADMIN");
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) return { ok: false, error: "invalid submission id" };
  try {
    const { dir } = approveSubmission(id);
    const h = await headers();
    await audit(admin.id, "admin.plugin.approve", "plugin", dir, { submission: id }, h.get("x-forwarded-for") ?? undefined);
    revalidatePath("/admin/plugins");
    revalidatePath("/admin/plugins/marketplace");
    revalidatePath("/plugins");
    return { ok: true, dir };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Approve failed" };
  }
}

export async function rejectPluginSubmission(id: string) {
  const admin = await requireRole("ADMIN");
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) return { ok: false, error: "invalid submission id" };
  rejectSubmission(id);
  const h = await headers();
  await audit(admin.id, "admin.plugin.reject", "plugin", id, undefined, h.get("x-forwarded-for") ?? undefined);
  revalidatePath("/admin/plugins/marketplace");
  revalidatePath("/plugins");
  return { ok: true };
}
