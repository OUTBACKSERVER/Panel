import { NextResponse } from "next/server";
import { sweepOrders, sweepExternalNodes } from "@/lib/provisioning";
import { sweepEmails } from "@/lib/email-jobs";

/**
 * Background-job endpoint for serverless hosts (Vercel etc.) where the
 * in-process setInterval workers in instrumentation.ts can't run.
 *
 * Call it every ~60s from an external cron service (e.g. cron-job.org):
 *   GET https://<panel-domain>/api/internal/sweep?key=<INTERNAL_SWEEP_SECRET>
 *
 * Set INTERNAL_SWEEP_SECRET in the panel's env vars. Without it the route 404s.
 */
export async function GET(req: Request) {
  const secret = process.env.INTERNAL_SWEEP_SECRET;
  if (!secret) return NextResponse.json({ error: "not found" }, { status: 404 });
  const key = new URL(req.url).searchParams.get("key");
  if (key !== secret) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  await Promise.all([sweepOrders(), sweepExternalNodes(), sweepEmails()]);
  return NextResponse.json({ ok: true, at: new Date().toISOString() });
}
