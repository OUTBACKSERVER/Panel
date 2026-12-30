import type { HealthStatus } from "@/generated/prisma/client";

// Agents heartbeat every ~30s. If we haven't heard from a node in 90s it's
// effectively offline regardless of the last reported status.
export const NODE_STALE_MS = 60_000;

export function isNodeStale(lastSeenAt: Date | null | undefined): boolean {
  return !lastSeenAt || Date.now() - lastSeenAt.getTime() > NODE_STALE_MS;
}

export function effectiveNodeStatus(
  lastSeenAt: Date | null | undefined,
  reported: HealthStatus,
  maintenance: boolean,
): { status: HealthStatus; stale: boolean } {
  if (isNodeStale(lastSeenAt)) return { status: "OFFLINE", stale: true };
  return { status: maintenance ? "MAINTENANCE" : reported, stale: false };
}
