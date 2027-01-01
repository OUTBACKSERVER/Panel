import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canAccessServer } from "@/lib/server-access";
import { getPluginRuntime, pluginContext } from "@/lib/plugins";
import { resolveServerGame } from "@/lib/server-game";

// Plugin-defined dynamic endpoints. A plugin can export functions (e.g.
// `search`, `resolve`) that are callable via GET ?action=<name>, and `resolve`
// is used by POST installs: the plugin returns { url, path } and the panel
// downloads the file and writes it to the server through its node agent.

const MAX_DOWNLOAD_BYTES = 150 * 1024 * 1024;

async function authorize(dir: string, serverId: string) {
  const sess = await getSession();
  if (!sess) return { error: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  const server = serverId
    ? await prisma.server.findUnique({ where: { id: serverId }, include: { node: true } })
    : null;
  if (!server || !(await canAccessServer(sess.user, server))) {
    return { error: NextResponse.json({ error: "not found" }, { status: 404 }) };
  }
  const runtime = getPluginRuntime(dir);
  if (!runtime) return { error: NextResponse.json({ error: "plugin not found" }, { status: 404 }) };
  const game = await resolveServerGame(server);
  const ctx = pluginContext(runtime.plugin, {
    id: server.id,
    name: server.name,
    gameSlug: game.gameSlug,
    loader: game.loader,
    version: game.version,
    userId: sess.user.id,
    isStaff: sess.user.role !== "USER",
  });
  return { server, runtime, ctx };
}

function collectParams(req: NextRequest, body?: Record<string, unknown>) {
  const out: Record<string, string> = {};
  req.nextUrl.searchParams.forEach((v, k) => {
    if (!["server", "action"].includes(k)) out[k] = v.slice(0, 300);
  });
  if (body) {
    for (const [k, v] of Object.entries(body)) {
      if (k !== "server" && k !== "action" && typeof v === "string") out[k] = v.slice(0, 300);
    }
  }
  return out;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ dir: string }> }) {
  const { dir } = await params;
  const serverId = req.nextUrl.searchParams.get("server") ?? "";
  const auth = await authorize(dir, serverId);
  if ("error" in auth) return auth.error;

  const action = req.nextUrl.searchParams.get("action") ?? "search";
  if (!/^[a-zA-Z0-9_-]{1,40}$/.test(action)) {
    return NextResponse.json({ error: "invalid action" }, { status: 400 });
  }
  const fn = auth.runtime.mod[action];
  if (typeof fn !== "function") {
    return NextResponse.json({ error: "plugin endpoint not found" }, { status: 404 });
  }

  try {
    const result = await (fn as (c: unknown, p: unknown) => Promise<unknown>)(
      auth.ctx,
      collectParams(req),
    );
    return NextResponse.json(result ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    // Plugin code runs in a vm realm, so errors aren't instanceof Error.
    const msg = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e);
    return NextResponse.json({ error: msg || "plugin error" }, { status: 500 });
  }
}

// POST ?server=<id>&action=install — plugin's `resolve` returns
// { url, path, restart? }; panel downloads url and writes it to the server.
export async function POST(req: NextRequest, { params }: { params: Promise<{ dir: string }> }) {
  const { dir } = await params;
  const serverId = req.nextUrl.searchParams.get("server") ?? "";
  const body = await req.json().catch(() => ({} as Record<string, unknown>));
  const auth = await authorize(dir, serverId || String(body.server ?? ""));
  if ("error" in auth) return auth.error;
  const { server, runtime, ctx } = auth;

  if (!server.node) return NextResponse.json({ error: "server has no node assigned" }, { status: 400 });
  const resolveFn = runtime.mod.resolve;
  if (typeof resolveFn !== "function") {
    return NextResponse.json({ error: "plugin does not support installs" }, { status: 400 });
  }

  let info: { url?: string; path?: string; restart?: boolean };
  try {
    info = (await (resolveFn as (c: unknown, p: unknown) => Promise<unknown>)(
      ctx,
      collectParams(req, body),
    )) as typeof info;
  } catch (e) {
    const msg = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e);
    return NextResponse.json({ error: msg || "resolve failed" }, { status: 400 });
  }
  if (!info?.url || !info?.path) {
    return NextResponse.json({ error: "plugin did not return a download" }, { status: 400 });
  }
  if (!/^https:\/\//.test(info.url)) {
    return NextResponse.json({ error: "invalid download url" }, { status: 400 });
  }
  const rel = String(info.path).replace(/\\/g, "/");
  if (rel.includes("..") || rel.startsWith("/") || rel.length > 200) {
    return NextResponse.json({ error: "invalid target path" }, { status: 400 });
  }

  // Download the file panel-side (plugins never see node credentials).
  let fileBuf: Buffer;
  try {
    const dl = await fetch(info.url, {
      redirect: "follow",
      signal: AbortSignal.timeout(120_000),
      headers: { "User-Agent": "OutbackPanel/1.0" },
    });
    if (!dl.ok) return NextResponse.json({ error: `download failed: HTTP ${dl.status}` }, { status: 502 });
    const len = Number(dl.headers.get("content-length") ?? 0);
    if (len > MAX_DOWNLOAD_BYTES) return NextResponse.json({ error: "file too large" }, { status: 413 });
    const ct = dl.headers.get("content-type") ?? "";
    if (/text\/html/i.test(ct)) {
      return NextResponse.json({ error: "source returned a web page, not a file" }, { status: 502 });
    }
    fileBuf = Buffer.from(await dl.arrayBuffer());
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "download failed" }, { status: 502 });
  }
  if (fileBuf.length === 0 || fileBuf.length > MAX_DOWNLOAD_BYTES) {
    return NextResponse.json({ error: "empty or oversized download" }, { status: 502 });
  }

  const agentBase = `${server.node.scheme}://${server.node.fqdn}`;
  const agentHeaders = {
    Authorization: `Bearer ${server.node.secret}`,
    "Content-Type": "application/json",
  };

  try {
    const wres = await fetch(`${agentBase}/v1/servers/${server.uuid}/file`, {
      method: "PUT",
      headers: agentHeaders,
      body: JSON.stringify({
        path: rel,
        content: fileBuf.toString("base64"),
        encoding: "base64",
      }),
      signal: AbortSignal.timeout(120_000),
    });
    const wdata = await wres.json().catch(() => ({}));
    if (!wres.ok || wdata.ok === false) {
      return NextResponse.json(
        { error: (wdata as { error?: string }).error ?? `node write failed: HTTP ${wres.status}` },
        { status: 502 },
      );
    }
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "node unreachable" }, { status: 502 });
  }

  // Restart so the new file is picked up (mods/plugins need a restart).
  let restarted = false;
  if (info.restart !== false && server.status === "ONLINE") {
    try {
      const rres = await fetch(`${agentBase}/v1/servers/${server.uuid}/restart`, {
        method: "POST",
        headers: agentHeaders,
        signal: AbortSignal.timeout(15_000),
      });
      restarted = rres.ok;
    } catch {
      // restart is best-effort
    }
  }

  return NextResponse.json({ ok: true, path: rel, bytes: fileBuf.length, restarted });
}
