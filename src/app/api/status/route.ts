import { NextResponse } from "next/server";
import { getStatusPayload } from "@/lib/status-data";

// Public status endpoint. The independent status page host consumes this
// (or reads the DB directly) — it must never require panel authentication.
export async function GET() {
  const payload = await getStatusPayload();
  return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
}
