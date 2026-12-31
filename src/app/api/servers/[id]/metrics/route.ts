import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { canAccessServer } from "@/lib/server-access";


const RANGES: Record<string, number> = {
  "30m": 30 * 60 * 1000,
  "1h": 60 * 60 * 1000,
  "6h": 6 * 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const server = await prisma.server.findUnique({ where: { id } });
  if (!server) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await canAccessServer(session.user, server))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const range = req.nextUrl.searchParams.get("range") ?? "1h";
  const windowMs = RANGES[range] ?? RANGES["1h"];
  const since = new Date(Date.now() - windowMs);

  const metrics = await prisma.serverMetric.findMany({
    where: { serverId: id, recordedAt: { gte: since } },
    orderBy: { recordedAt: "asc" },
    select: { recordedAt: true, cpuPercent: true, memoryMb: true, diskMb: true, netRxBytes: true, netTxBytes: true },
  });

  return NextResponse.json({ range, metrics });
}
