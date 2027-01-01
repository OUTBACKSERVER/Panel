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

export async function updateNodeAgent(nodeId: string): Promise<{ ok: boolean; error?: string }> {
  await requireRole("ADMIN");
  const { prisma } = await import("@/lib/prisma");
  const node = await prisma.node.findUnique({ where: { id: nodeId } });
  if (!node) return { ok: false, error: "Node not found" };

  try {
    const res = await fetch(`${node.scheme}://${node.fqdn}/self-update`, {
      method: "POST",
      headers: { Authorization: `Bearer ${node.secret}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { ok: false, error: `Agent returned ${res.status}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Node unreachable" };
  }
}
