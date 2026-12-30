"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { requireRole, audit } from "@/lib/auth";
import { saveSettings, SETTING_KEYS } from "@/lib/settings";

export interface SettingsResult {
  ok: boolean;
  error?: string;
}

const str = (fd: FormData, key: string, max = 500) => String(fd.get(key) ?? "").trim().slice(0, max);

export async function savePanelSettings(_prev: SettingsResult | null, formData: FormData): Promise<SettingsResult> {
  const admin = await requireRole("ADMIN");
  const name = str(formData, "panelName", 60);
  if (!name) return { ok: false, error: "Panel name is required" };
  await saveSettings({
    [SETTING_KEYS.panelName]: name,
    [SETTING_KEYS.panelTagline]: str(formData, "panelTagline", 200),
  });
  const h = await headers();
  await audit(admin.id, "admin.settings.panel", "settings", "panel", { name }, h.get("x-forwarded-for") ?? undefined);
  revalidatePath("/admin/settings");
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveSmtpSettings(_prev: SettingsResult | null, formData: FormData): Promise<SettingsResult> {
  const admin = await requireRole("ADMIN");
  const port = str(formData, "smtpPort", 10);
  if (port && (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535)) {
    return { ok: false, error: "SMTP port must be a number between 1 and 65535" };
  }
  const entries: Record<string, string> = {
    [SETTING_KEYS.smtpEnabled]: formData.get("smtpEnabled") === "on" ? "true" : "false",
    [SETTING_KEYS.smtpHost]: str(formData, "smtpHost", 255),
    [SETTING_KEYS.smtpPort]: port,
    [SETTING_KEYS.smtpUser]: str(formData, "smtpUser", 255),
    [SETTING_KEYS.smtpFrom]: str(formData, "smtpFrom", 255),
  };
  const pass = str(formData, "smtpPass", 500);
  if (pass) entries[SETTING_KEYS.smtpPass] = pass; // blank keeps existing
  await saveSettings(entries);
  const h = await headers();
  await audit(admin.id, "admin.settings.smtp", "settings", "smtp", undefined, h.get("x-forwarded-for") ?? undefined);
  revalidatePath("/admin/settings");
  return { ok: true };
}
