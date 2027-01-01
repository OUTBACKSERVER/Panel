import { prisma } from "@/lib/prisma";
import { sendEmail, emailLayout } from "@/lib/email";

const REMINDER_WINDOW_MS = 72 * 60 * 60 * 1000; // remind when renewal is < 3 days away
const SWEEP_MS = 60_000;

function prefOn(prefs: unknown, key: string, fallback: boolean): boolean {
  if (prefs && typeof prefs === "object") {
    const v = (prefs as Record<string, unknown>)[key];
    if (typeof v === "boolean") return v;
  }
  return fallback;
}

export function notifyPref(prefs: unknown, key: string, fallback = false): boolean {
  return prefOn(prefs, key, fallback);
}

async function restartServer(node: { fqdn: string; scheme: string; secret: string }, uuid: string) {
  const url = `${node.scheme}://${node.fqdn}/v1/servers/${uuid}/restart`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${node.secret}`, "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(10_000),
  });
  return res.ok;
}

/** Send renewal reminder emails for subscriptions renewing within 72h.
 *  Deduped per subscription+renewal date via a Setting row. */
async function sweepRenewalReminders() {
  const now = new Date();
  const horizon = new Date(now.getTime() + REMINDER_WINDOW_MS);
  const subs = await prisma.subscription.findMany({
    where: { status: "active", renewsAt: { gt: now, lt: horizon } },
    include: { product: true },
    take: 50,
  });
  const users = await prisma.user.findMany({
    where: { id: { in: [...new Set(subs.map((s) => s.userId))] } },
    select: { id: true, email: true, username: true },
  });
  const byId = new Map(users.map((u) => [u.id, u]));
  for (const sub of subs) {
    const user = byId.get(sub.userId);
    if (!sub.renewsAt || !user?.email) continue;
    const key = `email.reminder.${sub.id}`;
    const marker = sub.renewsAt.toISOString();
    const existing = await prisma.setting.findUnique({ where: { key } });
    if (existing?.value === marker) continue;

    const when = sub.renewsAt.toUTCString();
    const sent = await sendEmail(
      user.email,
      `Your OutbackServers subscription renews ${when}`,
      emailLayout(
        "Subscription renewal reminder",
        `<p>Hi ${user.username},</p>
         <p>Your <strong>${sub.product.name}</strong> subscription renews on <strong>${when}</strong>.</p>
         <p>Make sure a valid payment method is on file — failed renewals can suspend your service.</p>
         <p>You can manage billing anytime from your panel dashboard.</p>`,
      ),
    );
    if (sent) {
      await prisma.setting.upsert({
        where: { key },
        create: { key, value: marker },
        update: { value: marker },
      });
    }
  }
}

/** Run scheduled daily restarts ("HH:MM" UTC) for servers that opted in. */
async function sweepScheduledRestarts() {
  const now = new Date();
  const hhmm = `${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")}`;
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  const servers = await prisma.server.findMany({
    where: { restartDaily: { not: "" }, nodeId: { not: null } },
    include: { node: true, user: { select: { email: true, username: true } } },
    take: 100,
  });
  for (const s of servers) {
    if (s.restartDaily !== hhmm) continue;
    if (s.lastScheduledRestart && s.lastScheduledRestart >= todayStart) continue;
    if (!s.node) continue;

    const ok = await restartServer(
      { fqdn: s.node.fqdn, scheme: s.node.scheme, secret: s.node.secret },
      s.uuid,
    ).catch(() => false);
    await prisma.server.update({
      where: { id: s.id },
      data: { lastScheduledRestart: now },
    });
    if (ok && notifyPref(s.notifyPrefs, "stateChange")) {
      if (s.user.email) {
        await sendEmail(
          s.user.email,
          `Scheduled restart: ${s.name}`,
          emailLayout(
            "Scheduled restart",
            `<p>Hi ${s.user.username},</p>
             <p>Your scheduled daily restart ran for <strong>${s.name}</strong> at ${hhmm} UTC.</p>`,
          ),
        ).catch(() => {});
      }
    }
  }
}

let running = false;

export async function sweepEmails() {
  if (running) return;
  running = true;
  try {
    await sweepRenewalReminders();
    await sweepScheduledRestarts();
  } catch (e) {
    console.error("[email-jobs] sweep failed:", e instanceof Error ? e.message : e);
  } finally {
    running = false;
  }
}

let timer: ReturnType<typeof setInterval> | null = null;

export function startEmailWorker() {
  if (timer) return;
  timer = setInterval(() => { void sweepEmails(); }, SWEEP_MS);
  timer.unref?.();
  void sweepEmails();
  console.log("[email] notification worker started (60s sweep)");
}
