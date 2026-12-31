import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { canAccessServer } from "@/lib/server-access";

export const instant = false;

type Ctx = { params: Promise<{ id: string }> };

async function authorize(id: string) {
  const session = await getSession();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const server = await prisma.server.findUnique({ where: { id }, include: { node: true } });
  if (!server) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  if (!(await canAccessServer(session.user, server))) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  if (!server.node) return { error: NextResponse.json({ error: "No node assigned" }, { status: 400 }) };
  return { server };
}

function agentUrl(server: { node: { fqdn: string; scheme: string } | null }, path: string) {
  return `${server.node!.scheme}://${server.node!.fqdn}${path}`;
}

function agentHeaders(server: { node: { secret: string } | null }) {
  return { Authorization: `Bearer ${server.node!.secret}`, "Content-Type": "application/json" };
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const auth = await authorize(id);
  if ("error" in auth) return auth.error;
  const { server } = auth;

  const rel = req.nextUrl.searchParams.get("path") ?? "";
  const filePath = req.nextUrl.searchParams.get("file");

  try {
    if (filePath !== null) {
      const res = await fetch(
        `${agentUrl(server, `/v1/servers/${server.uuid}/file`)}?path=${encodeURIComponent(filePath)}`,
        { headers: agentHeaders(server), signal: AbortSignal.timeout(10_000) },
      );
      const data = await res.json();
      return NextResponse.json(data, { status: res.status });
    }
    const res = await fetch(
      `${agentUrl(server, `/v1/servers/${server.uuid}/files`)}?path=${encodeURIComponent(rel)}`,
      { headers: agentHeaders(server), signal: AbortSignal.timeout(10_000) },
    );
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Node unreachable" }, { status: 502 });
  }
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const auth = await authorize(id);
  if ("error" in auth) return auth.error;
  const { server } = auth;

  const body = await req.json().catch(() => null);
  if (!body?.path || typeof body.content !== "string") {
    return NextResponse.json({ error: "path and content required" }, { status: 400 });
  }

  try {
    const res = await fetch(agentUrl(server, `/v1/servers/${server.uuid}/file`), {
      method: "PUT",
      headers: agentHeaders(server),
      body: JSON.stringify({ path: body.path, content: body.content, encoding: body.encoding }),
      signal: AbortSignal.timeout(15_000),
    });
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Node unreachable" }, { status: 502 });
  }
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const auth = await authorize(id);
  if ("error" in auth) return auth.error;
  const { server } = auth;

  const rel = req.nextUrl.searchParams.get("path") ?? "";
  try {
    const res = await fetch(
      `${agentUrl(server, `/v1/servers/${server.uuid}/file`)}?path=${encodeURIComponent(rel)}`,
      { method: "DELETE", headers: agentHeaders(server), signal: AbortSignal.timeout(10_000) },
    );
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Node unreachable" }, { status: 502 });
  }
}
