import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const instant = false;

// Node agent metrics upload — per-container CPU/RAM/network samples.
export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  const secret = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!secret) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const node = await prisma.node.findFirst({ where: { secret } });
  if (!node) return NextResponse.json({ error: "unknown node" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const samples = body?.samples;
  if (!Array.isArray(samples) || samples.length === 0) {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }

  const uuids = samples.map((s: { uuid?: string }) => s.uuid).filter(Boolean) as string[];
  const servers = await prisma.server.findMany({
    where: { nodeId: node.id, uuid: { in: uuids } },
    select: { id: true, uuid: true },
  });
  const byUuid = new Map(servers.map((s) => [s.uuid, s.id]));

  const rows = samples.flatMap(
    (s: { uuid?: string; cpuPercent?: number; memoryMb?: number; netRxBytes?: number; netTxBytes?: number }) => {
      const serverId = s.uuid ? byUuid.get(s.uuid) : undefined;
      if (!serverId) return [];
      return [{
        serverId,
        cpuPercent: Number(s.cpuPercent ?? 0),
        memoryMb: Number(s.memoryMb ?? 0),
        diskMb: 0,
        netRxBytes: BigInt(Math.max(0, Number(s.netRxBytes ?? 0))),
        netTxBytes: BigInt(Math.max(0, Number(s.netTxBytes ?? 0))),
      }];
    },
  );

  if (rows.length > 0) {
    await prisma.serverMetric.createMany({ data: rows });
    // Retention: drop samples older than 30 days.
    await prisma.serverMetric.deleteMany({
      where: { recordedAt: { lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } },
    });
  }

  return NextResponse.json({ ok: true, ingested: rows.length });
}
