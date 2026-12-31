"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { setPluginEnabled, approveSubmission, rejectSubmission, removePlugin, setPluginConfig, getPluginConfig, listPlugins } from "@/lib/plugins";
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

export async function uninstallPlugin(dir: string) {
  const admin = await requireRole("ADMIN");
  if (!/^[a-zA-Z0-9_-]+$/.test(dir)) return { ok: false, error: "invalid plugin dir" };
  try {
    removePlugin(dir);
    const h = await headers();
    await audit(admin.id, "admin.plugin.uninstall", "plugin", dir, undefined, h.get("x-forwarded-for") ?? undefined);
    revalidatePath("/admin/plugins");
    revalidatePath("/admin/plugins/marketplace");
    revalidatePath("/plugins");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Uninstall failed" };
  }
}

export async function savePluginConfig(dir: string, json: string) {
  const admin = await requireRole("ADMIN");
  if (!/^[a-zA-Z0-9_-]+$/.test(dir)) return { ok: false, error: "invalid plugin dir" };
  if (!listPlugins().some((p) => p.dir === dir)) return { ok: false, error: "plugin not installed" };
  if (json.length > 64 * 1024) return { ok: false, error: "config too large (max 64KB)" };
  let config: unknown;
  try {
    config = JSON.parse(json);
  } catch {
    return { ok: false, error: "invalid JSON" };
  }
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    return { ok: false, error: "config must be a JSON object" };
  }
  setPluginConfig(dir, config as Record<string, unknown>);
  const h = await headers();
  await audit(admin.id, "admin.plugin.config", "plugin", dir, undefined, h.get("x-forwarded-for") ?? undefined);
  revalidatePath("/admin/plugins");
  revalidatePath(`/admin/plugins/${dir}`);
  revalidatePath("/plugins");
  return { ok: true };
}

export async function getPluginConfigAction(dir: string) {
  await requireRole("ADMIN");
  if (!/^[a-zA-Z0-9_-]+$/.test(dir)) return { ok: false as const, error: "invalid plugin dir" };
  return { ok: true as const, config: getPluginConfig(dir) };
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
