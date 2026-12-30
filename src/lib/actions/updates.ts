"use server";

import { requireRole } from "@/lib/auth";
import { applyUpdate, checkForUpdates, scheduleRestart, type UpdateStatus } from "@/lib/updates";

export async function checkUpdates(): Promise<UpdateStatus> {
  await requireRole("ADMIN");
  return checkForUpdates();
}

export async function installUpdate(): Promise<{ ok: boolean; log: string; error?: string; restarting?: boolean }> {
  await requireRole("ADMIN");
  const res = await applyUpdate();
  if (res.ok) {
    scheduleRestart(3000);
    return { ...res, restarting: true };
  }
  return res;
}
