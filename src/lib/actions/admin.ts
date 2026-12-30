"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { getSession, audit, hashPassword } from "@/lib/auth";
import type { HealthStatus, UserRole, UserStatus } from "@/generated/prisma/client";

export type AdminResult = { ok: boolean; error?: string };

async function requireAdmin() {
  const ctx = await getSession();
  if (!ctx) redirect("/login");
  if (ctx.user.role !== "ADMIN") redirect("/dashboard");
  return ctx.user;
}

async function ip() {
  const h = await headers();
  return h.get("x-forwarded-for") ?? undefined;
}

// ---------- Users ----------

const userSchema = z.object({
  username: z.string().min(3).max(32),
  email: z.string().email(),
  password: z.string().min(8).max(128).optional(),
  role: z.enum(["USER", "SUPPORT", "ADMIN"]),
});

export async function createUser(_prev: AdminResult | null, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const parsed = userSchema.safeParse({
    username: formData.get("username"),
    email: formData.get("email"),
    password: formData.get("password") || undefined,
    role: formData.get("role") || "USER",
  });
  if (!parsed.success) return { ok: false, error: "Invalid input" };

  const password = parsed.data.password ?? randomBytes(12).toString("hex");
  const existing = await prisma.user.findFirst({
    where: { OR: [{ username: parsed.data.username }, { email: parsed.data.email.toLowerCase() }] },
  });
  if (existing) return { ok: false, error: "Username or email already in use" };

  const user = await prisma.user.create({
    data: {
      username: parsed.data.username,
      email: parsed.data.email.toLowerCase(),
      passwordHash: await hashPassword(password),
      role: parsed.data.role as UserRole,
      status: "ACTIVE",
      preferences: { create: {} },
    },
  });
  await audit((await getSession())?.user.id ?? null, "admin.user.create", "user", user.id, { username: user.username, role: user.role }, await ip());
  revalidatePath("/admin/users");
  return { ok: true };
}

export async function updateUser(userId: string, data: { role?: UserRole; status?: UserStatus }) {
  const admin = await requireAdmin();
  if (userId === admin.id && (data.role === "USER" || data.status === "SUSPENDED")) {
    return { ok: false, error: "You cannot demote or suspend yourself" };
  }
  await prisma.user.update({ where: { id: userId }, data });
  await audit(admin.id, "admin.user.update", "user", userId, data, await ip());
  revalidatePath("/admin/users");
  return { ok: true };
}

export async function deleteUser(userId: string) {
  const admin = await requireAdmin();
  if (userId === admin.id) return { ok: false, error: "You cannot delete yourself" };
  await prisma.user.delete({ where: { id: userId } });
  await audit(admin.id, "admin.user.delete", "user", userId, undefined, await ip());
  revalidatePath("/admin/users");
  return { ok: true };
}

export async function revokeUserSessions(userId: string) {
  const admin = await requireAdmin();
  await prisma.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await audit(admin.id, "admin.user.revoke_sessions", "user", userId, undefined, await ip());
  revalidatePath("/admin/users");
  return { ok: true };
}

// ---------- Nodes ----------

const nodeSchema = z.object({
  name: z.string().min(1).max(64),
  fqdn: z.string().min(1).max(255),
  scheme: z.enum(["http", "https"]).default("https"),
  location: z.string().max(128).default(""),
  memoryMb: z.coerce.number().int().min(0),
  diskMb: z.coerce.number().int().min(0),
  cpuCores: z.coerce.number().min(0),
});

export async function createNode(_prev: AdminResult | null, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const parsed = nodeSchema.safeParse({
    name: formData.get("name"),
    fqdn: formData.get("fqdn"),
    scheme: formData.get("scheme") || "https",
    location: formData.get("location") || "",
    memoryMb: formData.get("memoryMb") || 0,
    diskMb: formData.get("diskMb") || 0,
    cpuCores: formData.get("cpuCores") || 0,
  });
  if (!parsed.success) return { ok: false, error: "Invalid node configuration" };

  const secret = randomBytes(32).toString("hex");
  const node = await prisma.node.create({
    data: { ...parsed.data, secret, status: "OFFLINE" },
  });
  await prisma.nodeStatus.upsert({
    where: { nodeId: node.id },
    create: { nodeId: node.id, status: "OFFLINE", message: "Awaiting first heartbeat" },
    update: { status: "OFFLINE", message: "Awaiting first heartbeat" },
  });
  await audit((await getSession())?.user.id ?? null, "admin.node.create", "node", node.id, { name: node.name, fqdn: node.fqdn }, await ip());
  revalidatePath("/admin/nodes");
  return { ok: true };
}

export async function createLocalNode(): Promise<{ ok: boolean; error?: string; secret?: string }> {
  await requireAdmin();
  const secret = randomBytes(32).toString("hex");
  const node = await prisma.node.create({
    data: {
      name: "Local Node (this PC)",
      fqdn: "localhost:8090",
      scheme: "http",
      location: "local",
      secret,
      status: "OFFLINE",
    },
  });
  await prisma.nodeStatus.upsert({
    where: { nodeId: node.id },
    create: { nodeId: node.id, status: "OFFLINE", message: "Awaiting first heartbeat" },
    update: { status: "OFFLINE", message: "Awaiting first heartbeat" },
  });
  await audit((await getSession())?.user.id ?? null, "admin.node.create", "node", node.id, { name: node.name, fqdn: node.fqdn, local: true }, await ip());
  revalidatePath("/admin/nodes");
  return { ok: true, secret };
}

export async function setNodeMaintenance(nodeId: string, maintenance: boolean) {
  const admin = await requireAdmin();
  await prisma.node.update({ where: { id: nodeId }, data: { maintenance } });
  await prisma.nodeStatus.updateMany({
    where: { nodeId },
    data: { status: maintenance ? "MAINTENANCE" : "OPERATIONAL", message: maintenance ? "Node under maintenance" : "" },
  });
  await audit(admin.id, maintenance ? "admin.node.maintenance_on" : "admin.node.maintenance_off", "node", nodeId, undefined, await ip());
  revalidatePath("/admin/nodes");
  revalidatePath("/status");
  return { ok: true };
}

export async function removeNode(nodeId: string) {
  const admin = await requireAdmin();
  const servers = await prisma.server.count({ where: { nodeId } });
  if (servers > 0) return { ok: false, error: `Node still hosts ${servers} server(s)` };
  await prisma.nodeStatus.deleteMany({ where: { nodeId } });
  await prisma.node.delete({ where: { id: nodeId } });
  await audit(admin.id, "admin.node.delete", "node", nodeId, undefined, await ip());
  revalidatePath("/admin/nodes");
  return { ok: true };
}

// ---------- Templates ----------

const templateSchema = z.object({
  name: z.string().min(1).max(64),
  slug: z.string().min(1).max(64).regex(/^[a-z0-9-]+$/),
  category: z.string().max(32).default("game"),
  image: z.string().min(1).max(255),
  startupCommand: z.string().max(1000).default(""),
  minMemoryMb: z.coerce.number().int().min(0).default(512),
  recommendedMemoryMb: z.coerce.number().int().min(0).default(2048),
  minDiskMb: z.coerce.number().int().min(0).default(1024),
  description: z.string().max(500).default(""),
});

export async function createTemplate(_prev: AdminResult | null, formData: FormData): Promise<AdminResult> {
  await requireAdmin();
  const parsed = templateSchema.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug"),
    category: formData.get("category") || "game",
    image: formData.get("image"),
    startupCommand: formData.get("startupCommand") || "",
    minMemoryMb: formData.get("minMemoryMb") || 512,
    recommendedMemoryMb: formData.get("recommendedMemoryMb") || 2048,
    minDiskMb: formData.get("minDiskMb") || 1024,
    description: formData.get("description") || "",
  });
  if (!parsed.success) return { ok: false, error: "Invalid template" };

  await prisma.serverTemplate.create({ data: parsed.data });
  await audit((await getSession())?.user.id ?? null, "admin.template.create", "template", parsed.data.slug, undefined, await ip());
  revalidatePath("/admin/templates");
  revalidatePath("/servers/new");
  return { ok: true };
}

// ---------- Announcements & maintenance ----------

export async function createAnnouncement(_prev: AdminResult | null, formData: FormData): Promise<AdminResult> {
  const admin = await requireAdmin();
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  if (title.length < 3 || body.length < 3) return { ok: false, error: "Title and body required" };

  const pinned = formData.get("pinned") === "on";
  const publish = formData.get("publish") === "on";
  await prisma.announcement.create({
    data: { title, body, pinned, publishedAt: publish ? new Date() : null },
  });
  await audit(admin.id, "admin.announcement.create", "announcement", title, undefined, await ip());
  revalidatePath("/dashboard");
  revalidatePath("/admin/announcements");
  return { ok: true };
}

export async function setServiceStatus(key: string, status: HealthStatus, message: string) {
  const admin = await requireAdmin();
  await prisma.serviceStatus.upsert({
    where: { key },
    create: { key, label: key, status, message },
    update: { status, message },
  });
  await audit(admin.id, "admin.service_status", "service", key, { status, message }, await ip());
  revalidatePath("/status");
  revalidatePath("/admin/settings");
  return { ok: true };
}

export async function createIncident(_prev: AdminResult | null, formData: FormData): Promise<AdminResult> {
  const admin = await requireAdmin();
  const title = String(formData.get("title") ?? "").trim();
  if (title.length < 3) return { ok: false, error: "Title required" };
  const affected = formData.getAll("affected").map(String).filter(Boolean).slice(0, 20);
  await prisma.incident.create({
    data: {
      title,
      severity: (formData.get("severity") as HealthStatus) || "MAJOR_OUTAGE",
      affected,
      updates: [{ at: new Date().toISOString(), message: String(formData.get("message") ?? "Investigating") }],
    },
  });
  await audit(admin.id, "admin.incident.create", "incident", title, undefined, await ip());
  revalidatePath("/admin/incidents");
  revalidatePath("/status");
  return { ok: true };
}

export async function resolveIncident(incidentId: string) {
  const admin = await requireAdmin();
  await prisma.incident.update({
    where: { id: incidentId },
    data: { status: "RESOLVED", resolvedAt: new Date() },
  });
  await audit(admin.id, "admin.incident.resolve", "incident", incidentId, undefined, await ip());
  revalidatePath("/admin/incidents");
  revalidatePath("/status");
  return { ok: true };
}
