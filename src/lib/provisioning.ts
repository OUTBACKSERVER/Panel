import { prisma } from "@/lib/prisma";

const AGENT_TIMEOUT_MS = 10 * 60_000;

function gameEnv(gameSlug: string, config: Record<string, string>, templateEnv: Record<string, string>) {
  const env = { ...templateEnv };
  if (gameSlug.includes("minecraft")) {
    if (config.version) env.VERSION = config.version;
    if (config.software) env.TYPE = config.software;
    if (config.edition === "bedrock") env.VERSION = config.version ?? env.VERSION;
    env.EULA = "TRUE";
    env.ENABLE_RCON = "false";
  }
  // Pass through a small safe whitelist of config as env for other games.
  for (const [k, v] of Object.entries(config)) {
    if (/^[A-Za-z_]{1,30}$/.test(k) && /^[\w .:/@+-]{1,200}$/.test(v)) {
      env[`GAME_${k.toUpperCase()}`] = v;
    }
  }
  return env;
}

/** Provision the server for a paid order. Safe to call repeatedly — guarded by order status. */
export async function provisionOrder(orderId: string): Promise<{ ok: boolean; error?: string }> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      game: { include: { template: true } },
      product: true,
      node: true,
    },
  });
  if (!order) return { ok: false, error: "Order not found" };
  if (order.serverId) return { ok: true };
  if (order.status !== "PAID" && order.status !== "PROVISIONING") {
    return { ok: false, error: `Order is ${order.status}` };
  }

  // VPS and dedicated plans are hosted on external nodes running the
  // external-node agent (registered under Admin → VPS/Dedicated nodes).
  // Game plans keep using the Docker node-agent path below.
  const extKind = order.product.type === "vps" ? "VPS" : order.product.type === "dedicated" ? "DEDICATED" : null;
  if (extKind) {
    // VPS/dedicated orders are fulfilled manually — an admin assigns them to
    // an external node from /admin/orders.
    return { ok: false, error: "VPS/dedicated orders require manual node assignment" };
  }
  if (!order.game) {
    await prisma.order.update({ where: { id: order.id }, data: { status: "FAILED", error: "Order has no game assigned" } });
    return { ok: false, error: "No game" };
  }

  const template = order.game.template;
  if (!template) {
    await prisma.order.update({ where: { id: order.id }, data: { status: "FAILED", error: "Game has no server template assigned" } });
    return { ok: false, error: "No template" };
  }

  // Claim the order so concurrent workers don't double-provision.
  const claimed = await prisma.order.updateMany({
    where: { id: order.id, status: { in: ["PAID", "PROVISIONING"] }, serverId: null },
    data: { status: "PROVISIONING" },
  });
  if (claimed.count === 0) return { ok: true };

  const node =
    order.node ??
    (await prisma.node.findFirst({ where: { status: "OPERATIONAL", maintenance: false }, orderBy: { createdAt: "asc" } }));
  if (!node) {
    await prisma.order.update({ where: { id: order.id }, data: { status: "FAILED", error: "No operational node available" } });
    return { ok: false, error: "No node" };
  }

  const config = (order.config ?? {}) as Record<string, string>;
  const env = gameEnv(order.game.slug, config, (template.envVars ?? {}) as Record<string, string>);

  const server = await prisma.server.create({
    data: {
      userId: order.userId,
      nodeId: node.id,
      templateId: template.id,
      name: order.name || `${order.game.name} Server`,
      memoryMb: Math.max(order.product.memoryMb, template.minMemoryMb),
      cpuPercent: order.product.cpuPercent,
      diskMb: Math.max(order.product.diskMb, template.minDiskMb),
      status: "PROVISIONING",
      environment: env,
      allocation: template.ports ?? {},
      description: `Ordered: ${order.game.name} (${order.billingPeriod})`,
    },
  });

  const spec = {
    uuid: server.uuid,
    name: server.name,
    image: template.image,
    startupCommand: template.startupCommand,
    env,
    memoryMb: server.memoryMb,
    cpuPercent: server.cpuPercent,
    diskMb: server.diskMb,
    ports: (template.ports ?? []) as { container: number; host?: number }[],
    crashRecovery: server.crashRecovery,
  };

  const res = await fetch(`${node.scheme}://${node.fqdn}/v1/servers/${server.uuid}/provision`, {
    method: "POST",
    headers: { Authorization: `Bearer ${node.secret}`, "Content-Type": "application/json" },
    body: JSON.stringify(spec),
    signal: AbortSignal.timeout(AGENT_TIMEOUT_MS),
  }).catch(() => null);

  if (!res?.ok) {
    let detail = res ? `agent returned ${res.status}` : "node unreachable";
    if (res) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      if (body?.error) detail = `${res.status}: ${body.error}`;
    }
    await prisma.server.update({ where: { id: server.id }, data: { status: "OFFLINE" } });
    await prisma.order.update({
      where: { id: order.id },
      data: { status: "FAILED", error: detail.slice(0, 500) },
    });
    await prisma.notification.create({
      data: {
        userId: order.userId,
        title: "Server provisioning failed",
        body: `"${server.name}" could not be provisioned: ${detail}.`,
        type: "server",
      },
    });
    return { ok: false, error: detail };
  }

  await prisma.order.update({
    where: { id: order.id },
    data: { status: "PROVISIONED", serverId: server.id, nodeId: node.id, error: "" },
  });
  await prisma.notification.create({
    data: {
      userId: order.userId,
      title: "Server is being set up",
      body: `"${server.name}" (${order.game.name}) is provisioning on ${node.name}.`,
      type: "server",
    },
  });
  return { ok: true };
}

/** Assign a paid VPS/dedicated order to an external node (admin-chosen or best-match). */
export async function provisionExternalOrder(orderId: string, kind: "VPS" | "DEDICATED", preferredNodeId?: string): Promise<{ ok: boolean; error?: string }> {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { product: true, game: true } });
  if (!order) return { ok: false, error: "Order not found" };
  if (order.serverId) return { ok: true };

  const claimed = await prisma.order.updateMany({
    where: { id: order.id, status: { in: ["PAID", "PROVISIONING"] }, serverId: null },
    data: { status: "PROVISIONING" },
  });
  if (claimed.count === 0) return { ok: true };

  // Prefer the customer's chosen region, then an online node, then any node
  // of the right kind so the order still lands on the node page.
  const wantRegion = ((order.config ?? {}) as Record<string, string>).region ?? "";
  const node = preferredNodeId
    ? await prisma.externalNode.findFirst({ where: { id: preferredNodeId, kind } })
    : (wantRegion
      ? await prisma.externalNode.findFirst({ where: { kind, region: wantRegion, status: "online" }, orderBy: { createdAt: "asc" } })
      : null) ??
    (await prisma.externalNode.findFirst({ where: { kind, status: "online" }, orderBy: { createdAt: "asc" } })) ??
    (wantRegion
      ? await prisma.externalNode.findFirst({ where: { kind, region: wantRegion }, orderBy: { createdAt: "asc" } })
      : null) ??
    (await prisma.externalNode.findFirst({ where: { kind }, orderBy: { createdAt: "asc" } }));

  if (!node) {
    await prisma.order.update({
      where: { id: order.id },
      data: { status: "FAILED", error: `No ${kind === "VPS" ? "VPS" : "dedicated"} node registered — add one under Admin → ${kind === "VPS" ? "VPS" : "Dedicated"} nodes` },
    });
    return { ok: false, error: "No external node" };
  }

  const srv = await prisma.externalServer.create({
    data: {
      userId: order.userId,
      externalNodeId: node.id,
      name: order.name || `${order.game?.name ?? order.product.name} ${kind === "VPS" ? "VPS" : "Server"}`,
      externalId: "", // agent id filled in by admin link or agent self-registration
      status: "unknown",
    },
  });

  // Best-effort: register the server with the agent so console/status work.
  const { registerExternalServerOnAgent, fetchExternalServerStatus } = await import("@/lib/external");
  const reg = await registerExternalServerOnAgent(node, srv.uuid, srv.name).catch(() => null);
  const agentStatus = reg?.ok ? await fetchExternalServerStatus(node, srv.uuid).catch(() => null) : null;
  if (agentStatus) {
    await prisma.externalServer.update({ where: { id: srv.id }, data: { status: agentStatus } });
  }

  await prisma.order.update({
    where: { id: order.id },
    data: {
      status: "PROVISIONED",
      serverId: srv.id,
      error: node.status === "online" ? "" : "Assigned to node — agent offline, finish setup once it is online",
    },
  });
  await prisma.notification.create({
    data: {
      userId: order.userId,
      title: `${kind === "VPS" ? "VPS" : "Dedicated server"} ordered`,
      body: `"${srv.name}" was assigned to ${node.name}. It will appear under ${kind === "VPS" ? "My VPS" : "Dedicated Servers"} in your panel.`,
      type: "server",
    },
  });
  return { ok: true };
}

let timer: ReturnType<typeof setInterval> | null = null;
let running = false;

/** Scan for paid orders awaiting provisioning. Runs inside the panel server. */
export async function sweepOrders() {
  if (running) return;
  running = true;
  try {
    const pending = await prisma.order.findMany({
      where: { status: "PAID", serverId: null, product: { type: "game" } },
      select: { id: true },
      take: 5,
      orderBy: { createdAt: "asc" },
    });
    for (const o of pending) {
      await provisionOrder(o.id).catch(() => {});
    }
  } finally {
    running = false;
  }
}

export function startOrderWorker() {
  if (timer) return;
  timer = setInterval(() => { void sweepOrders(); }, 30_000);
  timer.unref?.();
  void sweepOrders();
  console.log("[orders] provisioning worker started (30s sweep)");
}

let extTimer: ReturnType<typeof setInterval> | null = null;
let extRunning = false;

/** Ping every external VPS/dedicated node every 30s so status recovers
 *  automatically when an agent comes back online. */
export async function sweepExternalNodes() {
  if (extRunning) return;
  extRunning = true;
  try {
    const { prisma } = await import("@/lib/prisma");
    const { pingExternalNode } = await import("@/lib/external");
    const nodes = await prisma.externalNode.findMany({ select: { id: true } });
    for (const n of nodes) {
      await pingExternalNode(n.id).catch(() => {});
    }
  } finally {
    extRunning = false;
  }
}

export function startExternalNodeWorker() {
  if (extTimer) return;
  extTimer = setInterval(() => { void sweepExternalNodes(); }, 30_000);
  extTimer.unref?.();
  void sweepExternalNodes();
  console.log("[external] node monitor started (30s sweep)");
}
