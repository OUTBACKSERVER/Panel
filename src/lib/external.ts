import { prisma } from "@/lib/prisma";

const TIMEOUT_MS = 8000;

type NodeRef = { host: string; port: number; token: string };

function agentUrl(node: NodeRef, path: string) {
  return `http://${node.host}:${node.port}${path}`;
}

async function callAgent<T = unknown>(
  node: NodeRef,
  method: "GET" | "POST",
  path: string,
  body?: unknown,
): Promise<{ ok: boolean; status?: number; data?: T; error?: string }> {
  try {
    const res = await fetch(agentUrl(node, path), {
      method,
      headers: { Authorization: `Bearer ${node.token}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    const data = (await res.json().catch(() => null)) as T | null;
    return res.ok ? { ok: true, status: res.status, data: data ?? undefined } : { ok: false, status: res.status, error: `agent returned ${res.status}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "node unreachable" };
  }
}

export async function pingExternalNode(nodeId: string) {
  const node = await prisma.externalNode.findUnique({ where: { id: nodeId } });
  if (!node) return { ok: false as const, error: "Node not found" };
  const r = await callAgent(node, "GET", "/v1/health");
  await prisma.externalNode.update({
    where: { id: nodeId },
    data: { status: r.ok ? "online" : "offline", lastSeenAt: r.ok ? new Date() : node.lastSeenAt },
  });
  return r.ok ? { ok: true as const } : { ok: false as const, error: r.error };
}

export async function fetchExternalServerStatus(node: NodeRef, externalId: string) {
  if (!externalId) return null;
  const r = await callAgent<{ status?: string }>(node, "GET", `/v1/servers/${encodeURIComponent(externalId)}/status`);
  return r.ok ? (r.data?.status ?? "unknown") : null;
}

export async function powerExternalServer(node: NodeRef, externalId: string, action: "start" | "stop" | "restart") {
  if (!externalId) return { ok: false as const, error: "Server isn't linked to the agent yet" };
  return callAgent(node, "POST", `/v1/servers/${encodeURIComponent(externalId)}/power`, { action });
}

export async function fetchExternalServerMetrics(node: NodeRef, externalId: string) {
  if (!externalId) return null;
  const r = await callAgent<Record<string, unknown>>(node, "GET", `/v1/servers/${encodeURIComponent(externalId)}/metrics`);
  return r.ok ? (r.data ?? null) : null;
}

export async function fetchExternalConsole(node: NodeRef, externalId: string) {
  if (!externalId) return null;
  const r = await callAgent<{ console?: { at: string; kind: string; text: string }[] }>(
    node, "GET", `/v1/servers/${encodeURIComponent(externalId)}/console`);
  return r.ok ? (r.data?.console ?? []) : null;
}

export async function registerExternalServerOnAgent(node: NodeRef, id: string, name: string) {
  return callAgent(node, "POST", "/v1/servers", { id, name });
}

export async function listExternalFiles(node: NodeRef, externalId: string, dirPath: string) {
  if (!externalId) return null;
  const r = await callAgent<{ path?: string; entries?: { name: string; type: string; size: number; mtime: string }[]; error?: string }>(
    node, "GET", `/v1/servers/${encodeURIComponent(externalId)}/files?path=${encodeURIComponent(dirPath || "")}`);
  return r.ok ? r.data ?? null : null;
}

export async function readExternalFile(node: NodeRef, externalId: string, filePath: string) {
  if (!externalId) return null;
  const r = await callAgent<{ path?: string; content?: string; truncated?: boolean; size?: number; error?: string }>(
    node, "GET", `/v1/servers/${encodeURIComponent(externalId)}/file?path=${encodeURIComponent(filePath)}`);
  return r.ok ? r.data ?? null : null;
}

export async function sendExternalConsole(node: NodeRef, externalId: string, command: string) {
  if (!externalId) return { ok: false as const, error: "Server isn't linked to the agent yet" };
  return callAgent<{ output?: string; exitCode?: number }>(
    node, "POST", `/v1/servers/${encodeURIComponent(externalId)}/console`, { command });
}
