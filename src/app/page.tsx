export const instant = false;

import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";

export default async function Home() {
  const ctx = await getSession();
  if (!ctx) redirect("/login");
  redirect(ctx.user.role === "USER" ? "/dashboard" : "/admin");
}
