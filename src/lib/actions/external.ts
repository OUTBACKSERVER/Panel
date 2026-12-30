"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser, audit } from "@/lib/auth";
import { pingExternalNode, fetchExternalServerStatus, powerExternalServer, fetchExternalServerMetrics, fetchExternalConsole, sendExternalConsole, registerExternalServerOnAgent, listExternalFiles, readExternalFile } from "@/lib/external";

export type ExtResult = { ok: boolean; error?: string };

async function ip() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? undefined;
}

const nodeSchema = z.object({
  kind: z.enum(["VPS", "DEDICATED"]),
  name: z.string().min(1).max(80),
  region: z.string().max(120).default(""),
  host: z.string().min(1).max(255),
  port: z.coerce.number().int().min(1).max(65535),
  token: z.string().min(8).max(200),
});

export async function addExternalNode(_prev: ExtResult | null, formData: FormData): Promise<ExtResult> {
  const admin = await requireRole("ADMIN");
  const parsed = nodeSchema.safeParse({
    kind: formData.get("kind"),
    name: formData.get("name"),
    region: formData.get("region") || "",
    host: formData.get("host"),
    port: formData.get("port"),
    token: formData.get("token"),
  });
  if (!parsed.success) return { ok: false, error: "Name, host, port (1-65535) and a token (8+ chars) are required." };
  const d = parsed.data;
  const dupe = await prisma.externalNode.findFirst({ where: { name: d.name, kind: d.kind } });
  if (dupe) return { ok: false, error: "A node with that name already exists for this type." };
  const node = await prisma.externalNode.create({
    data: { name: d.name, kind: d.kind, region: d.region.trim(), host: d.host.trim(), port: d.port, token: d.token.trim() },
  });
  await audit(admin.id, "admin.external_node.add", "external_node", node.id, { kind: d.kind, host: d.host, port: d.port }, await ip());
  revalidatePath("/admin/vps-nodes");
  revalidatePath("/admin/dedicated-nodes");
  return { ok: true };
}

export async function deleteExternalNode(nodeId: string): Promise<ExtResult> {
  const admin = await requireRole("ADMIN");
  const count = await prisma.externalServer.count({ where: { externalNodeId: nodeId } });
  if (count > 0) return { ok: false, error: `Node still has ${count} linked server(s) — unlink them first.` };
  await prisma.externalNode.delete({ where: { id: nodeId } });
  await audit(admin.id, "admin.external_node.delete", "external_node", nodeId, undefined, await ip());
  revalidatePath("/admin/vps-nodes");
  revalidatePath("/admin/dedicated-nodes");
  return { ok: true };
}

export async function testExternalNode(nodeId: string): Promise<ExtResult> {
  await requireRole("ADMIN");
  const r = await pingExternalNode(nodeId);
  revalidatePath("/admin/vps-nodes");
  revalidatePath("/admin/dedicated-nodes");
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

const linkSchema = z.object({
  nodeId: z.string().min(1),
  userId: z.string().min(1),
  name: z.string().min(1).max(64),
  externalId: z.string().max(120).default(""),
});

/** Link an external node to a customer as one of their VPS/dedicated servers. */
export async function linkExternalServer(_prev: ExtResult | null, formData: FormData): Promise<ExtResult> {
  const admin = await requireRole("ADMIN");
  const parsed = linkSchema.safeParse({
    nodeId: formData.get("nodeId"),
    userId: formData.get("userId"),
    name: formData.get("name"),
    externalId: formData.get("externalId"),
  });
  if (!parsed.success) return { ok: false, error: "Pick a customer and enter a server name." };
  const d = parsed.data;
  const node = await prisma.externalNode.findUnique({ where: { id: d.nodeId } });
  if (!node) return { ok: false, error: "Node not found." };
  const target = await prisma.user.findUnique({ where: { id: d.userId }, select: { id: true } });
  if (!target) return { ok: false, error: "Customer not found." };

  const srv = await prisma.externalServer.create({
    data: { userId: d.userId, externalNodeId: node.id, name: d.name, externalId: d.externalId },
  });

  // Register the server with the agent so it appears in console/status.
  // Best-effort — the 30s node monitor will keep the node status fresh.
  const agentId = d.externalId || srv.uuid;
  const reg = await registerExternalServerOnAgent(node, agentId, srv.name);
  if (reg.ok) {
    const st = await fetchExternalServerStatus(node, agentId);
    if (st) await prisma.externalServer.update({ where: { id: srv.id }, data: { status: st } });
  }

  await audit(admin.id, "admin.external_server.link", "external_server", srv.id, { node: node.name, userId: d.userId }, await ip());
  revalidatePath("/admin/vps-nodes");
  revalidatePath("/admin/dedicated-nodes");
  revalidatePath("/vps");
  revalidatePath("/dedicated");
  return { ok: true };
}

export async function unlinkExternalServer(serverId: string): Promise<ExtResult> {
  const admin = await requireRole("ADMIN");
  await prisma.externalServer.delete({ where: { id: serverId } });
  await audit(admin.id, "admin.external_server.unlink", "external_server", serverId, undefined, await ip());
  revalidatePath("/admin/vps-nodes");
  revalidatePath("/admin/dedicated-nodes");
  revalidatePath("/vps");
  revalidatePath("/dedicated");
  return { ok: true };
}

/** Refresh a server's live status from its node agent (owner or staff). */
export async function refreshExternalServer(serverId: string): Promise<ExtResult> {
  const user = await requireUser();
  const srv = await prisma.externalServer.findUnique({
    where: { id: serverId },
    include: { externalNode: true, user: true },
  });
  if (!srv) return { ok: false, error: "Server not found." };
  if (user.role === "USER" && srv.userId !== user.id) return { ok: false, error: "Forbidden." };
  const agentId = srv.externalId || srv.uuid;
  const status = await fetchExternalServerStatus(srv.externalNode, agentId);
  const metrics = await fetchExternalServerMetrics(srv.externalNode, agentId);
  if (status || metrics) {
    await prisma.externalServer.update({
      where: { id: serverId },
      data: {
        ...(status ? { status } : {}),
        ...(metrics ? { metrics: metrics as object } : {}),
      },
    });
    revalidatePath("/vps");
    revalidatePath("/dedicated");
    revalidatePath(`/external/${serverId}`);
  }
  return { ok: true };
}

export type LiveServer = {
  status: string;
  metrics: Record<string, unknown> | null;
  console: { at: string; kind: string; text: string }[] | null;
};

/** Live poll for the manage page — hits the agent directly, no DB writes. */
export async function getExternalServerLive(serverId: string): Promise<LiveServer | { error: string }> {
  const user = await requireUser();
  const srv = await prisma.externalServer.findUnique({
    where: { id: serverId },
    include: { externalNode: true, user: true },
  });
  if (!srv) return { error: "Server not found." };
  if (user.role === "USER" && srv.userId !== user.id) return { error: "Forbidden." };
  const agentId = srv.externalId || srv.uuid;
  const [status, metrics, consoleLog] = await Promise.all([
    fetchExternalServerStatus(srv.externalNode, agentId),
    fetchExternalServerMetrics(srv.externalNode, agentId),
    fetchExternalConsole(srv.externalNode, agentId),
  ]);
  if (status) {
    await prisma.externalServer.update({ where: { id: serverId }, data: { status, ...(metrics ? { metrics: metrics as object } : {}) } });
  }
  return { status: status ?? srv.status, metrics: metrics as Record<string, unknown> | null, console: consoleLog };
}

/** Run a console command on the server via its node agent (owner or staff). */
export async function externalServerConsole(serverId: string, command: string): Promise<{ ok: boolean; output?: string; error?: string }> {
  const user = await requireUser();
  const trimmed = command.trim();
  if (!trimmed) return { ok: false, error: "Enter a command." };
  if (trimmed.length > 2000) return { ok: false, error: "Command too long." };
  const srv = await prisma.externalServer.findUnique({
    where: { id: serverId },
    include: { externalNode: true, user: true },
  });
  if (!srv) return { ok: false, error: "Server not found." };
  if (user.role === "USER" && srv.userId !== user.id) return { ok: false, error: "Forbidden." };
  const agentId = srv.externalId || srv.uuid;
  const r = await sendExternalConsole(srv.externalNode, agentId, trimmed);
  await audit(user.id, "external_server.console", "external_server", serverId, { command: trimmed.slice(0, 200), ok: r.ok }, await ip());
  if (r.ok) {
    const data = r.data as { output?: string } | undefined;
    return { ok: true, output: data?.output ?? "(no output)" };
  }
  return { ok: false, error: r.error ?? "Console request failed" };
}

async function ownedServer(serverId: string) {
  const user = await requireUser();
  const srv = await prisma.externalServer.findUnique({
    where: { id: serverId },
    include: { externalNode: true, user: true },
  });
  if (!srv) return null;
  if (user.role === "USER" && srv.userId !== user.id) return null;
  return srv;
}

export type FileEntry = { name: string; type: string; size: number; mtime: string };

/** List a directory on the host via the node agent (owner or staff). */
export async function getExternalFiles(serverId: string, dirPath: string): Promise<{ ok: boolean; path?: string; entries?: FileEntry[]; error?: string }> {
  const srv = await ownedServer(serverId);
  if (!srv) return { ok: false, error: "Server not found." };
  const agentId = srv.externalId || srv.uuid;
  const r = await listExternalFiles(srv.externalNode, agentId, dirPath || "");
  if (!r) return { ok: false, error: "Agent unreachable or path not allowed." };
  if (r.error) return { ok: false, error: r.error };
  return { ok: true, path: r.path, entries: r.entries ?? [] };
}

/** Read a text file on the host via the node agent (owner or staff). */
export async function readExternalFileAction(serverId: string, filePath: string): Promise<{ ok: boolean; content?: string; truncated?: boolean; error?: string }> {
  const srv = await ownedServer(serverId);
  if (!srv) return { ok: false, error: "Server not found." };
  if (!filePath || filePath.length > 1000) return { ok: false, error: "Invalid path." };
  const agentId = srv.externalId || srv.uuid;
  const r = await readExternalFile(srv.externalNode, agentId, filePath);
  if (!r) return { ok: false, error: "Agent unreachable or file not readable." };
  if (r.error) return { ok: false, error: r.error };
  return { ok: true, content: r.content ?? "", truncated: r.truncated };
}

export async function externalServerPower(serverId: string, action: "start" | "stop" | "restart"): Promise<ExtResult> {
  const user = await requireUser();
  const srv = await prisma.externalServer.findUnique({
    where: { id: serverId },
    include: { externalNode: true, user: true },
  });
  if (!srv) return { ok: false, error: "Server not found." };
  if (user.role === "USER" && srv.userId !== user.id) return { ok: false, error: "Forbidden." };

  const agentId = srv.externalId || srv.uuid;
  const r = await powerExternalServer(srv.externalNode, agentId, action);
  await audit(user.id, `external_server.${action}`, "external_server", serverId, { ok: r.ok, error: r.error }, await ip());
  // Optimistic status update; agent is source of truth on next refresh.
  const next = action === "stop" ? "stopped" : action === "start" ? "running" : srv.status;
  if (r.ok) await prisma.externalServer.update({ where: { id: serverId }, data: { status: next } });
  revalidatePath("/vps");
  revalidatePath("/dedicated");
  return r.ok ? { ok: true } : { ok: false, error: r.error ?? "Node agent request failed" };
}
