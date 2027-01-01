"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession, audit } from "@/lib/auth";
import { getSettings, SETTING_KEYS } from "@/lib/settings";
import { canAccessServer, isServerOwnerOrStaff } from "@/lib/server-access";
import { resolveServerGame } from "@/lib/server-game";
import type { ServerStatus } from "@/generated/prisma/client";

export type ActionResult = { ok: boolean; error?: string };

async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for") ?? undefined;
}

async function getUserOrNull() {
  return (await getSession())?.user ?? null;
}

const AGENT_TIMEOUT_MS = 8000;

async function callNodeAgent(
  node: { fqdn: string; scheme: string; secret: string },
  serverUuid: string,
  action: "start" | "stop" | "restart" | "kill" | "reinstall",
): Promise<{ ok: boolean; error?: string }> {
  const url = `${node.scheme}://${node.fqdn}/v1/servers/${serverUuid}/${action}`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${node.secret}`, "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(AGENT_TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, error: `Node agent returned ${res.status}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Node unreachable" };
  }
}

const statusForAction: Record<string, ServerStatus> = {
  start: "STARTING",
  stop: "STOPPING",
  restart: "STARTING",
};

export async function serverAction(serverId: string, action: "start" | "stop" | "restart" | "reinstall" | "delete") {
  const user = await getUserOrNull();
  if (!user) return { ok: false, error: "Not authenticated" };

  const server = await prisma.server.findUnique({
    where: { id: serverId },
    include: { node: true, user: true },
  });
  if (!server) return { ok: false, error: "Server not found" };

  const isStaff = user.role !== "USER";
  // Subusers may power/reinstall but the stricter delete check below still
  // requires ownership or staff.
  if (!(await canAccessServer(user, server))) return { ok: false, error: "Forbidden" };
  if (server.status === "SUSPENDED" && !isStaff) return { ok: false, error: "Server is suspended" };

  const ip = await clientIp();

  if (action === "delete") {
    // Owners may delete their own servers; staff may delete any.
    if (!isStaff && server.userId !== user.id) return { ok: false, error: "Forbidden" };
    if (server.node) {
      await fetch(`${server.node.scheme}://${server.node.fqdn}/v1/servers/${server.uuid}/delete`, {
        method: "POST",
        headers: { Authorization: `Bearer ${server.node.secret}`, "Content-Type": "application/json" },
        body: "{}",
        signal: AbortSignal.timeout(AGENT_TIMEOUT_MS),
      }).catch(() => {});
    }
    await prisma.server.delete({ where: { id: server.id } });
    await audit(user.id, "server.delete", "server", server.id, { name: server.name }, ip);
    revalidatePath("/admin/servers");
    revalidatePath("/servers");
    revalidatePath("/dashboard");
    redirect("/dashboard");
  }

  if (!server.node) return { ok: false, error: "Server has no assigned node" };

  const result = await callNodeAgent(server.node, server.uuid, action);
  if (!result.ok) {
    await audit(user.id, `server.${action}.failed`, "server", server.id, { error: result.error }, ip);
    return { ok: false, error: result.error ?? "Node agent request failed" };
  }

  const nextStatus = statusForAction[action] ?? server.status;
  await prisma.server.update({ where: { id: server.id }, data: { status: nextStatus } });
  await audit(user.id, `server.${action}`, "server", server.id, { name: server.name }, ip);

  if (action !== "reinstall") {
    await prisma.notification.create({
      data: {
        userId: server.userId,
        title: `Server ${action} requested`,
        body: `"${server.name}" received a ${action} command from the node agent.`,
        type: "server",
      },
    });
  }

  revalidatePath(`/servers/${server.id}`);
  revalidatePath("/servers");
  revalidatePath("/dashboard");
  revalidatePath("/admin/servers");
  return { ok: true };
}

const createSchema = z.object({
  userId: z.string().optional(),
  name: z.string().min(1).max(64),
  nodeId: z.string().min(1),
  templateId: z.string().optional(),
  memoryMb: z.coerce.number().int().min(128).max(65536),
  cpuPercent: z.coerce.number().int().min(10).max(1600),
  diskMb: z.coerce.number().int().min(512).max(1048576),
});

export async function createServer(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const user = await getUserOrNull();
  if (!user) return { ok: false, error: "Not authenticated" };
  // Store-wide kill switch (website admin → Store controls). Missing = enabled.
  const toggles = await getSettings([SETTING_KEYS.serverCreation]);
  if (toggles[SETTING_KEYS.serverCreation] === "false") {
    return { ok: false, error: "Server creation is currently disabled." };
  }
  // Only staff can create servers — customers order plans via the website shop.
  if (user.role === "USER") return { ok: false, error: "Only administrators can create servers" };
  const ip = await clientIp();

  const isStaff = true;
  const parsed = createSchema.safeParse({
    userId: formData.get("userId") ?? undefined,
    name: formData.get("name"),
    nodeId: formData.get("nodeId"),
    templateId: formData.get("templateId") || undefined,
    memoryMb: formData.get("memoryMb"),
    cpuPercent: formData.get("cpuPercent"),
    diskMb: formData.get("diskMb"),
  });
  if (!parsed.success) return { ok: false, error: "Invalid server configuration" };

  const ownerId = isStaff && parsed.data.userId ? parsed.data.userId : user.id;
  if (ownerId !== user.id) {
    const target = await prisma.user.findUnique({ where: { id: ownerId } });
    if (!target) return { ok: false, error: "Customer not found" };
  }

  const node = await prisma.node.findUnique({ where: { id: parsed.data.nodeId } });
  if (!node) return { ok: false, error: "Node not found" };
  if (node.status !== "OPERATIONAL") return { ok: false, error: "Selected node is not operational" };

  const template = parsed.data.templateId
    ? await prisma.serverTemplate.findUnique({ where: { id: parsed.data.templateId } })
    : null;

  const isMinecraft = Boolean(template?.image.includes("minecraft"));
  const eulaAccepted = formData.get("eulaAccepted") === "on";
  if (isMinecraft && !eulaAccepted) {
    return { ok: false, error: "You must accept the Minecraft EULA to create this server." };
  }
  const envVars = { ...((template?.envVars ?? {}) as Record<string, string>) };
  if (isMinecraft) envVars.EULA = "TRUE";

  const memoryMb = Math.max(parsed.data.memoryMb, template?.minMemoryMb ?? 0);
  const diskMb = Math.max(parsed.data.diskMb, template?.minDiskMb ?? 0);

  // Enforce per-customer server count limit (default 3 until plans are wired)
  const count = await prisma.server.count({ where: { userId: ownerId } });
  if (count >= 3 && !isStaff) {
    return { ok: false, error: "Server limit reached. Contact support to raise your limit." };
  }

  const server = await prisma.server.create({
    data: {
      userId: ownerId,
      nodeId: node.id,
      templateId: template?.id,
      name: parsed.data.name,
      memoryMb,
      cpuPercent: parsed.data.cpuPercent,
      diskMb,
      status: "PROVISIONING",
      environment: envVars,
      allocation: template?.ports ?? {},
    },
    include: { node: true },
  });

  // Hand the full spec to the node agent, which creates and starts the container.
  if (server.node) {
    const spec = {
      uuid: server.uuid,
      name: server.name,
      image: template?.image ?? "",
      startupCommand: template?.startupCommand ?? "",
      env: envVars,
      memoryMb: server.memoryMb,
      cpuPercent: server.cpuPercent,
      diskMb: server.diskMb,
      ports: (template?.ports ?? []) as { container: number; host?: number }[],
      crashRecovery: server.crashRecovery,
    };
    const res = await fetch(`${server.node.scheme}://${server.node.fqdn}/v1/servers/${server.uuid}/provision`, {
      method: "POST",
      headers: { Authorization: `Bearer ${server.node.secret}`, "Content-Type": "application/json" },
      body: JSON.stringify(spec),
      // Image pulls can take several minutes on first provision.
      signal: AbortSignal.timeout(10 * 60_000),
    }).catch(() => null);

    if (!res?.ok) {
      let detail = res ? `agent returned ${res.status}` : "node unreachable";
      if (res) {
        const body = await res.json().catch(() => null) as { error?: string } | null;
        if (body?.error) detail = `${res.status}: ${body.error}`;
      }
      await prisma.server.update({ where: { id: server.id }, data: { status: "OFFLINE" } });
      await prisma.notification.create({
        data: {
          userId: ownerId,
          title: "Provisioning failed",
          body: `"${server.name}" could not be provisioned: ${detail}.`,
          type: "server",
        },
      });
      await audit(user.id, "server.provision.failed", "server", server.id, { error: detail }, ip ?? undefined);
      revalidatePath("/servers");
      return { ok: false, error: `Provisioning failed: ${detail}` };
    }
  }

  await audit(user.id, "server.create", "server", server.id, { name: server.name, node: node.name }, ip);
  await prisma.notification.create({
    data: {
      userId: ownerId,
      title: "Server provisioning started",
      body: `"${server.name}" is being provisioned on ${node.name}.`,
      type: "server",
    },
  });

  revalidatePath("/servers");
  revalidatePath("/dashboard");
  revalidatePath("/admin/servers");
  redirect(`/servers/${server.id}`);
}

export async function suspendServer(serverId: string, suspend: boolean) {
  const user = await getUserOrNull();
  if (!user || user.role === "USER") return { ok: false, error: "Forbidden" };
  const server = await prisma.server.findUnique({ where: { id: serverId } });
  if (!server) return { ok: false, error: "Server not found" };

  await prisma.server.update({
    where: { id: serverId },
    data: { status: suspend ? "SUSPENDED" : "OFFLINE" },
  });
  await audit(user.id, suspend ? "server.suspend" : "server.unsuspend", "server", serverId, undefined, await clientIp());
  revalidatePath("/admin/servers");
  revalidatePath("/servers");
  return { ok: true };
}

export async function updateServerResources(serverId: string, memoryMb: number, cpuPercent: number, diskMb: number) {
  const user = await getUserOrNull();
  if (!user || user.role === "USER") return { ok: false, error: "Forbidden" };
  const server = await prisma.server.findUnique({ where: { id: serverId }, include: { node: true } });
  if (!server?.node) return { ok: false, error: "Server or node not found" };

  // Apply new limits on the node agent first, then persist.
  const res = await fetch(`${server.node.scheme}://${server.node.fqdn}/v1/servers/${server.uuid}/resources`, {
    method: "POST",
    headers: { Authorization: `Bearer ${server.node.secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ memoryMb, cpuPercent, diskMb }),
    signal: AbortSignal.timeout(AGENT_TIMEOUT_MS),
  }).catch(() => null);

  if (!res?.ok) return { ok: false, error: "Node agent rejected the resource update" };

  await prisma.server.update({ where: { id: serverId }, data: { memoryMb, cpuPercent, diskMb } });
  await audit(user.id, "server.resources.update", "server", serverId, { memoryMb, cpuPercent, diskMb }, await clientIp());
  revalidatePath(`/servers/${serverId}`);
  revalidatePath("/admin/servers");
  return { ok: true };
}

// ---- Subusers: extra panel users granted access to a server ----

export async function addServerSubuser(serverId: string, username: string): Promise<ActionResult> {
  const user = await getUserOrNull();
  if (!user) return { ok: false, error: "Not authenticated" };
  const server = await prisma.server.findUnique({ where: { id: serverId } });
  if (!server) return { ok: false, error: "Server not found" };
  if (!isServerOwnerOrStaff(user, server)) return { ok: false, error: "Forbidden" };

  const name = username.trim();
  if (!name) return { ok: false, error: "Username required" };
  const target = await prisma.user.findFirst({
    where: { username: { equals: name, mode: "insensitive" } },
    select: { id: true, username: true, role: true },
  });
  if (!target) return { ok: false, error: "No user with that username" };
  if (target.id === server.userId) return { ok: false, error: "That's the server owner" };
  if (target.role !== "USER") return { ok: false, error: "Staff already have access" };

  try {
    await prisma.serverSubuser.create({ data: { serverId, userId: target.id } });
  } catch {
    return { ok: false, error: "User already has access" };
  }
  await audit(user.id, "server.subuser.add", "server", serverId, { username: target.username }, await clientIp());
  revalidatePath(`/servers/${serverId}`);
  return { ok: true };
}

export async function removeServerSubuser(serverId: string, subuserId: string): Promise<ActionResult> {
  const user = await getUserOrNull();
  if (!user) return { ok: false, error: "Not authenticated" };
  const server = await prisma.server.findUnique({ where: { id: serverId } });
  if (!server) return { ok: false, error: "Server not found" };
  if (!isServerOwnerOrStaff(user, server)) return { ok: false, error: "Forbidden" };

  await prisma.serverSubuser.deleteMany({ where: { id: subuserId, serverId } });
  await audit(user.id, "server.subuser.remove", "server", serverId, { subuserId }, await clientIp());
  revalidatePath(`/servers/${serverId}`);
  return { ok: true };
}

// ---- Snapshots: stored on the node, proxied through the agent ----

async function agentCall(
  server: { uuid: string; node: { fqdn: string; scheme: string; secret: string } | null },
  path: string,
  init: RequestInit & { timeoutMs?: number } = {},
) {
  if (!server.node) return { ok: false as const, status: 400, error: "No node assigned" };
  const { timeoutMs = AGENT_TIMEOUT_MS, ...rest } = init;
  try {
    const res = await fetch(`${server.node.scheme}://${server.node.fqdn}${path}`, {
      ...rest,
      headers: { Authorization: `Bearer ${server.node.secret}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch (e) {
    return { ok: false as const, status: 502, error: e instanceof Error ? e.message : "Node unreachable" };
  }
}

const SNAP_NAME_RE = /^[\w .\-[\]()]{1,64}$/;

export async function listServerSnapshots(serverId: string) {
  const user = await getUserOrNull();
  if (!user) return { ok: false as const, error: "Not authenticated" };
  const server = await prisma.server.findUnique({ where: { id: serverId }, include: { node: true } });
  if (!server) return { ok: false as const, error: "Server not found" };
  if (!(await canAccessServer(user, server))) return { ok: false as const, error: "Forbidden" };
  const r = await agentCall(server, `/v1/servers/${server.uuid}/snapshots`);
  if (!r.ok) return { ok: false as const, error: (r.data as { error?: string })?.error ?? r.error ?? "Failed to list snapshots" };
  return { ok: true as const, snapshots: (r.data as { snapshots?: unknown[] }).snapshots ?? [] };
}

export async function createServerSnapshot(serverId: string, name: string): Promise<ActionResult> {
  const user = await getUserOrNull();
  if (!user) return { ok: false, error: "Not authenticated" };
  const server = await prisma.server.findUnique({ where: { id: serverId }, include: { node: true } });
  if (!server) return { ok: false, error: "Server not found" };
  if (!(await canAccessServer(user, server))) return { ok: false, error: "Forbidden" };
  const snapName = name.trim();
  if (!SNAP_NAME_RE.test(snapName)) return { ok: false, error: "Name may only contain letters, numbers, spaces, . _ - [ ] ( )" };

  const r = await agentCall(server, `/v1/servers/${server.uuid}/snapshot`, {
    method: "POST",
    body: JSON.stringify({ name: snapName }),
    timeoutMs: 300_000,
  });
  if (!r.ok) return { ok: false, error: (r.data as { error?: string })?.error ?? r.error ?? "Snapshot failed" };
  await audit(user.id, "server.snapshot.create", "server", serverId, { name: snapName }, await clientIp());
  return { ok: true };
}

export async function restoreServerSnapshot(serverId: string, name: string): Promise<ActionResult> {
  const user = await getUserOrNull();
  if (!user) return { ok: false, error: "Not authenticated" };
  const server = await prisma.server.findUnique({ where: { id: serverId }, include: { node: true } });
  if (!server) return { ok: false, error: "Server not found" };
  // Restore wipes the server's files — owner/staff only.
  if (!isServerOwnerOrStaff(user, server)) return { ok: false, error: "Forbidden" };

  const r = await agentCall(server, `/v1/servers/${server.uuid}/snapshot/restore`, {
    method: "POST",
    body: JSON.stringify({ name }),
    timeoutMs: 300_000,
  });
  if (!r.ok) return { ok: false, error: (r.data as { error?: string })?.error ?? r.error ?? "Restore failed" };
  await audit(user.id, "server.snapshot.restore", "server", serverId, { name }, await clientIp());
  revalidatePath(`/servers/${serverId}`);
  return { ok: true };
}

export async function deleteServerSnapshot(serverId: string, name: string): Promise<ActionResult> {
  const user = await getUserOrNull();
  if (!user) return { ok: false, error: "Not authenticated" };
  const server = await prisma.server.findUnique({ where: { id: serverId }, include: { node: true } });
  if (!server) return { ok: false, error: "Server not found" };
  if (!isServerOwnerOrStaff(user, server)) return { ok: false, error: "Forbidden" };

  const r = await agentCall(server, `/v1/servers/${server.uuid}/snapshot?name=${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
  if (!r.ok) return { ok: false, error: (r.data as { error?: string })?.error ?? r.error ?? "Delete failed" };
  await audit(user.id, "server.snapshot.delete", "server", serverId, { name }, await clientIp());
  return { ok: true };
}

export async function updateServerSettings(
  serverId: string,
  data: {
    name?: string;
    description?: string;
    crashRecovery?: boolean;
    notifyPrefs?: Record<string, boolean>;
    restartDaily?: string;
  },
): Promise<ActionResult> {
  const user = await getUserOrNull();
  if (!user) return { ok: false, error: "Not authenticated" };
  const server = await prisma.server.findUnique({ where: { id: serverId } });
  if (!server) return { ok: false, error: "Server not found" };
  if (!isServerOwnerOrStaff(user, server)) return { ok: false, error: "Forbidden" };

  const patch: {
    name?: string;
    description?: string;
    crashRecovery?: boolean;
    notifyPrefs?: Record<string, boolean>;
    restartDaily?: string;
    lastScheduledRestart?: Date | null;
  } = {};
  if (data.name !== undefined) {
    const name = data.name.trim();
    if (!name || name.length > 64) return { ok: false, error: "Name must be 1-64 characters" };
    patch.name = name;
  }
  if (data.description !== undefined) patch.description = data.description.slice(0, 500);
  if (data.crashRecovery !== undefined) patch.crashRecovery = data.crashRecovery;
  if (data.notifyPrefs !== undefined) {
    const allowed = ["crash", "stateChange", "recovery", "backup"];
    const clean: Record<string, boolean> = {};
    for (const k of allowed) {
      const v = data.notifyPrefs[k];
      if (typeof v === "boolean") clean[k] = v;
    }
    patch.notifyPrefs = clean;
  }
  if (data.restartDaily !== undefined) {
    const v = data.restartDaily.trim();
    if (v !== "" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) {
      return { ok: false, error: "Restart time must be HH:MM (UTC) or empty." };
    }
    if (v !== server.restartDaily) patch.lastScheduledRestart = null;
    patch.restartDaily = v;
  }
  if (Object.keys(patch).length === 0) return { ok: false, error: "Nothing to update" };

  await prisma.server.update({ where: { id: serverId }, data: patch });
  await audit(user.id, "server.settings.update", "server", serverId, patch, await clientIp());
  revalidatePath(`/servers/${serverId}`);
  return { ok: true };
}

const MINECRAFT_SOFTWARES = new Set([
  "VANILLA", "PAPER", "PURPUR", "SPIGOT", "FABRIC", "FORGE", "NEOFORGE", "QUILT",
]);
const MC_VERSION_RE = /^[0-9][0-9A-Za-z.\-+]{0,31}$/;

// Change the server software (Paper -> Fabric, etc.) and/or Minecraft version.
// The node agent merges the new env into the stored spec and recreates the
// container while keeping the world and files intact.
export async function changeServerSoftware(
  serverId: string,
  software: string,
  version: string,
): Promise<ActionResult> {
  const user = await getUserOrNull();
  if (!user) return { ok: false, error: "Not authenticated" };

  const type = software.trim().toUpperCase();
  const ver = version.trim();
  if (!MINECRAFT_SOFTWARES.has(type)) return { ok: false, error: "Unsupported software" };
  if (!MC_VERSION_RE.test(ver)) return { ok: false, error: "Invalid version (e.g. 1.20.1)" };

  const server = await prisma.server.findUnique({ where: { id: serverId }, include: { node: true } });
  if (!server) return { ok: false, error: "Server not found" };
  if (!isServerOwnerOrStaff(user, server)) return { ok: false, error: "Forbidden" };

  const { gameSlug } = await resolveServerGame(server);
  if (gameSlug !== "minecraft-java") {
    return { ok: false, error: "Software changes are only supported for Minecraft Java servers" };
  }
  if (!server.node) return { ok: false, error: "Server has no node assigned" };

  const env = {
    TYPE: type,
    VERSION: ver,
    GAME_SOFTWARE: type.toLowerCase(),
    GAME_VERSION: ver,
  };

  const r = await agentCall(server, `/v1/servers/${server.uuid}/env`, {
    method: "POST",
    body: JSON.stringify({ env }),
    // First boot of a new loader can pull images / download installers.
    timeoutMs: 300_000,
  });
  if (!r.ok) {
    const detail = (r.data as { error?: string } | undefined)?.error ?? r.error ?? `agent returned ${r.status}`;
    return { ok: false, error: `Node agent rejected the change: ${detail}` };
  }

  const current = (server.environment ?? {}) as Record<string, unknown>;
  await prisma.server.update({
    where: { id: serverId },
    data: { environment: { ...current, ...env } },
  });
  await audit(user.id, "server.software.update", "server", serverId, { software: type, version: ver }, await clientIp());
  revalidatePath(`/servers/${serverId}`);
  return { ok: true };
}

// ---- Transfer a server to another node ----
// Streams the source agent's .tar.gz export straight into the target
// agent's /import endpoint, then repoints the DB row at the new node and
// removes the source copy.

const TRANSFER_TIMEOUT_MS = 15 * 60_000;

export async function transferServer(serverId: string, targetNodeId: string): Promise<ActionResult> {
  const user = await getUserOrNull();
  if (!user) return { ok: false, error: "Not authenticated" };

  const server = await prisma.server.findUnique({
    where: { id: serverId },
    include: { node: true, user: true },
  });
  if (!server) return { ok: false, error: "Server not found" };
  if (!isServerOwnerOrStaff(user, server)) return { ok: false, error: "Forbidden" };
  if (!server.node) return { ok: false, error: "Server has no node assigned" };
  if (server.nodeId === targetNodeId) return { ok: false, error: "Server is already on that node" };
  if (server.status === "PROVISIONING") return { ok: false, error: "Server is still provisioning" };

  const target = await prisma.node.findUnique({ where: { id: targetNodeId } });
  if (!target) return { ok: false, error: "Target node not found" };
  if (target.maintenance || target.status !== "OPERATIONAL") {
    return { ok: false, error: "Target node is not operational" };
  }
  const src = server.node;

  const headersFor = (secret: string) => ({ Authorization: `Bearer ${secret}` });

  // 1. Stop the server on the source so files are consistent.
  await fetch(`${src.scheme}://${src.fqdn}/v1/servers/${server.uuid}/stop`, {
    method: "POST",
    headers: { ...headersFor(src.secret), "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(AGENT_TIMEOUT_MS),
  }).catch(() => {});

  // 2. Stream export -> import between the two agents.
  let importRes: Response;
  try {
    const exp = await fetch(`${src.scheme}://${src.fqdn}/v1/servers/${server.uuid}/export`, {
      headers: headersFor(src.secret),
      signal: AbortSignal.timeout(TRANSFER_TIMEOUT_MS),
    });
    if (!exp.ok || !exp.body) {
      return { ok: false, error: `Source export failed (${exp.status})` };
    }
    importRes = await fetch(`${target.scheme}://${target.fqdn}/v1/servers/${server.uuid}/import`, {
      method: "POST",
      headers: { ...headersFor(target.secret), "Content-Type": "application/octet-stream" },
      body: exp.body,
      // @ts-expect-error Node fetch requires duplex for streaming bodies
      duplex: "half",
      signal: AbortSignal.timeout(TRANSFER_TIMEOUT_MS),
    });
  } catch (e) {
    return { ok: false, error: `Transfer failed: ${e instanceof Error ? e.message : "node unreachable"}` };
  }

  const importBody = (await importRes.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!importRes.ok || importBody.ok === false) {
    return { ok: false, error: `Target import failed: ${importBody.error ?? importRes.status}` };
  }

  // 3. Repoint the server at the new node. The agent already provisioned
  //    the container from the spec.json inside the archive.
  await prisma.server.update({
    where: { id: server.id },
    data: { nodeId: target.id, status: "STARTING" },
  });

  // 4. Remove the source copy.
  await fetch(`${src.scheme}://${src.fqdn}/v1/servers/${server.uuid}/delete`, {
    method: "POST",
    headers: { ...headersFor(src.secret), "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(AGENT_TIMEOUT_MS),
  }).catch(() => {});

  await prisma.notification.create({
    data: {
      userId: server.userId,
      title: "Server transferred",
      body: `"${server.name}" was moved from ${src.name} to ${target.name}. It will restart on the new node.`,
      type: "server",
    },
  });
  await audit(user.id, "server.transfer", "server", serverId, { from: src.name, to: target.name }, await clientIp());
  revalidatePath(`/servers/${serverId}`);
  return { ok: true };
}
