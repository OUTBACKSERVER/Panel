export const instant = false;

import { requireRole } from "@/lib/auth";
import { redirect } from "next/navigation";


export default async function AdminSupportPage() {
  await requireRole("ADMIN", "SUPPORT");
  redirect("/support");
}
