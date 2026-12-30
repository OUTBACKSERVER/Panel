"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession, audit } from "@/lib/auth";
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
  if (!isStaff && server.userId !== user.id) return { ok: false, error: "Forbidden" };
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
