import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendEmail, emailLayout } from "@/lib/email";
import { notifyPref } from "@/lib/email-jobs";

export const instant = false;

// Node agent heartbeat. Authenticated by the per-node bearer secret.
// Updates node liveness, host health metrics, and per-server power states.
export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  const secret = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!secret) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const node = await prisma.node.findFirst({ where: { secret } });
  if (!node) return NextResponse.json({ error: "unknown node" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "bad request" }, { status: 400 });

  const host = body.host ?? {};
  const dockerOk = body.dockerOk !== false;
  const serverStates: Record<string, string> = body.servers ?? {};

  const now = new Date();
  const degraded =
    host.cpuPercent > 90 || host.memPercent > 90 || host.diskPercent > 90 || !dockerOk;
  const status = node.maintenance
    ? "MAINTENANCE"
    : degraded
      ? "DEGRADED"
      : "OPERATIONAL";

  // Auto-detect node resources from the agent's first heartbeat when unset.
  const resourceUpdate =
    node.memoryMb === 0 || node.diskMb === 0 || node.cpuCores === 0
      ? {
          ...(node.memoryMb === 0 && host.memTotalMb ? { memoryMb: Number(host.memTotalMb) } : {}),
          ...(node.diskMb === 0 && host.diskTotalMb ? { diskMb: Number(host.diskTotalMb) } : {}),
          ...(node.cpuCores === 0 && host.cpuCores ? { cpuCores: Number(host.cpuCores) } : {}),
        }
      : {};

  const agentVersion = typeof body.agentVersion === "string" ? body.agentVersion.slice(0, 40) : "";
  const versionUpdate = agentVersion ? { agentVersion } : {};

  await prisma.$transaction([
    prisma.node.update({
      where: { id: node.id },
      data: { lastSeenAt: now, status, ...resourceUpdate, ...versionUpdate },
    }),
    prisma.nodeStatus.upsert({
      where: { nodeId: node.id },
      create: { nodeId: node.id, status, message: dockerOk ? "" : "Docker daemon unreachable" },
      update: { status, message: dockerOk ? "" : "Docker daemon unreachable" },
    }),
    prisma.nodeHealth.create({
      data: {
        nodeId: node.id,
        cpuPercent: Number(host.cpuPercent ?? 0),
        memPercent: Number(host.memPercent ?? 0),
        diskPercent: Number(host.diskPercent ?? 0),
        loadAvg: Number(host.loadAvg ?? 0),
        dockerOk,
      },
    }),
  ]);

  // Reconcile reported container states with DB server rows.
  const uuids = Object.keys(serverStates);
  if (uuids.length > 0) {
    const servers = await prisma.server.findMany({
      where: { nodeId: node.id, uuid: { in: uuids } },
      select: { id: true, uuid: true, status: true, userId: true, name: true, notifyPrefs: true, user: { select: { email: true } } },
    });
    for (const s of servers) {
      const st = serverStates[s.uuid];
      let next: typeof s.status | null = null;
      if (st === "running" && s.status !== "ONLINE" && s.status !== "STARTING") next = "ONLINE";
      if ((st === "exited" || st === "missing") && (s.status === "ONLINE" || s.status === "STARTING")) {
        next = st === "missing" ? "OFFLINE" : "CRASHED";
      }
      if (next) {
        await prisma.server.update({ where: { id: s.id }, data: { status: next } });
        if (next === "CRASHED" || next === "OFFLINE") {
          await prisma.notification.create({
            data: {
              userId: s.userId,
              title: `Server ${next === "CRASHED" ? "crashed" : "went offline"}`,
              body: `"${s.name}" on ${node.name} is ${next.toLowerCase()}. Crash recovery may restart it automatically.`,
              type: "server",
            },
          });
          await prisma.recoveryAttempt.create({
            data: { serverId: s.id, userId: s.userId, reason: `container ${st}`, status: "PENDING" },
          });
          if (notifyPref(s.notifyPrefs, "crash", true) && s.user.email) {
            void sendEmail(
              s.user.email,
              `Server ${next === "CRASHED" ? "crashed" : "went offline"}: ${s.name}`,
              emailLayout(
                `Server ${next === "CRASHED" ? "crashed" : "went offline"}`,
                `<p><strong>${s.name}</strong> on ${node.name} is now <strong>${next.toLowerCase()}</strong>.</p>
                 <p>Crash recovery may restart it automatically. You can check the console in your panel.</p>`,
              ),
            ).catch(() => {});
          }
        }
      }
    }
  }

  // Recovery events reported by the agent's crash-recovery engine.
  const recoveries = Array.isArray(body.recoveries) ? body.recoveries : [];
  for (const ev of recoveries) {
    if (!ev?.uuid || !ev?.result) continue;
    const server = await prisma.server.findFirst({
      where: { nodeId: node.id, uuid: String(ev.uuid) },
      select: { id: true, userId: true, name: true, notifyPrefs: true, user: { select: { email: true } } },
    });
    if (!server) continue;

    const result = String(ev.result);
    const status =
      result === "success" ? "SUCCESS" : result === "exhausted" ? "EXHAUSTED" : result === "skipped" ? "PENDING" : "FAILED";

    // Attach to the most recent pending attempt, else create one.
    const pending = await prisma.recoveryAttempt.findFirst({
      where: { serverId: server.id, status: "PENDING" },
      orderBy: { createdAt: "desc" },
    });
    if (pending && status !== "PENDING") {
      await prisma.recoveryAttempt.update({
        where: { id: pending.id },
        data: { status, attempts: Number(ev.attempt ?? pending.attempts), resolvedAt: new Date() },
      });
    } else if (status !== "PENDING") {
      await prisma.recoveryAttempt.create({
        data: {
          serverId: server.id,
          userId: server.userId,
          reason: String(ev.reason ?? "agent recovery"),
          status,
          attempts: Number(ev.attempt ?? 1),
          resolvedAt: new Date(),
        },
      });
    }

    if (result === "success") {
      await prisma.server.update({ where: { id: server.id }, data: { status: "ONLINE" } });
      await prisma.notification.create({
        data: {
          userId: server.userId,
          title: "Server recovered",
          body: `"${server.name}" crashed and was automatically restarted by the node agent.`,
          type: "server",
        },
      });
      if (notifyPref(server.notifyPrefs, "recovery", true) && server.user.email) {
        void sendEmail(
          server.user.email,
          `Server recovered: ${server.name}`,
          emailLayout(
            "Server recovered",
            `<p><strong>${server.name}</strong> crashed and was automatically restarted by the node agent.</p>`,
          ),
        ).catch(() => {});
      }
    } else if (result === "exhausted") {
      await prisma.notification.create({
        data: {
          userId: server.userId,
          title: "Crash recovery suspended",
          body: `"${server.name}" entered a crash loop. Automatic recovery is suspended — please check the server or contact support.`,
          type: "server",
        },
      });
      if (notifyPref(server.notifyPrefs, "crash", true) && server.user.email) {
        void sendEmail(
          server.user.email,
          `Crash recovery suspended: ${server.name}`,
          emailLayout(
            "Crash recovery suspended",
            `<p><strong>${server.name}</strong> entered a crash loop. Automatic recovery is suspended — please check the server or contact support.</p>`,
          ),
        ).catch(() => {});
      }
    } else if (result === "failed") {
      await prisma.notification.create({
        data: {
          userId: server.userId,
          title: "Crash recovery failed",
          body: `"${server.name}" could not be restarted automatically: ${String(ev.reason ?? "unknown error")}`,
          type: "server",
        },
      });
    }
  }

  return NextResponse.json({ ok: true });
}
