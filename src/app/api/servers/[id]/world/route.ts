import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { canAccessServer } from "@/lib/server-access";

export const instant = false;

type Ctx = { params: Promise<{ id: string }> };

const MAX_ZIP_BYTES = 500 * 1024 * 1024; // 500 MB

export async function POST(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const server = await prisma.server.findUnique({ where: { id }, include: { node: true } });
  if (!server) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await canAccessServer(session.user, server))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!server.node) return NextResponse.json({ error: "No node assigned" }, { status: 400 });

  const dir = req.nextUrl.searchParams.get("dir") ?? "world";
  if (!/^[a-zA-Z0-9_-]{1,64}(\/[a-zA-Z0-9_-]{1,64})*$/.test(dir)) {
    return NextResponse.json({ error: "invalid dir" }, { status: 400 });
  }

  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.length === 0) return NextResponse.json({ error: "empty upload" }, { status: 400 });
  if (buf.length > MAX_ZIP_BYTES) {
    return NextResponse.json({ error: "zip too large (500 MB max)" }, { status: 413 });
  }

  const agentBase = `${server.node.scheme}://${server.node.fqdn}`;
  const headers = {
    Authorization: `Bearer ${server.node.secret}`,
    "Content-Type": "application/octet-stream",
  };

  try {
    const res = await fetch(
      `${agentBase}/v1/servers/${server.uuid}/world?dir=${encodeURIComponent(dir)}&replace=1`,
      { method: "POST", headers, body: buf, signal: AbortSignal.timeout(300_000) },
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      return NextResponse.json(data, { status: res.status || 502 });
    }

    // World only loads on boot — restart if the server is currently online.
    let restarted = false;
    if (server.status === "ONLINE") {
      try {
        const rr = await fetch(`${agentBase}/v1/servers/${server.uuid}/restart`, {
          method: "POST",
          headers: { Authorization: `Bearer ${server.node.secret}`, "Content-Type": "application/json" },
          signal: AbortSignal.timeout(15_000),
        });
        restarted = rr.ok;
      } catch {
        restarted = false;
      }
    }

    return NextResponse.json({ ...data, restarted });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Node unreachable" }, { status: 502 });
  }
}
