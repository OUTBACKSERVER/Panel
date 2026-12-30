export const instant = false;

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";


// Staff see the unified server list with admin controls.
export default async function AdminServersPage() {
  await requireRole("ADMIN", "SUPPORT");
  redirect("/servers");
}
