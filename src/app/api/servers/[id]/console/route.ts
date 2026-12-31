import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { canAccessServer } from "@/lib/server-access";


export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const server = await prisma.server.findUnique({
    where: { id },
    include: { node: true },
  });
  if (!server) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await canAccessServer(session.user, server))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!server.node) return NextResponse.json({ error: "No node assigned" }, { status: 400 });

  try {
    const res = await fetch(
      `${server.node.scheme}://${server.node.fqdn}/v1/servers/${server.uuid}/logs?lines=200`,
      {
        headers: { Authorization: `Bearer ${server.node.secret}` },
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!res.ok) {
      return NextResponse.json({ error: `Node agent returned ${res.status}`, logs: [] }, { status: 502 });
    }
    const data = await res.json();
    return NextResponse.json({ logs: data.logs ?? [] });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Node unreachable", logs: [] },
      { status: 502 },
    );
  }
}
