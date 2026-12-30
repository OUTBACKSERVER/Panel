"use client";

import { useActionState } from "react";
import { createTemplate, type AdminResult } from "@/lib/actions/admin";
import { inputClass, btnPrimary } from "@/components/ui";

export function CreateTemplateForm() {
  const [state, formAction, pending] = useActionState<AdminResult | null, FormData>(createTemplate, null);

  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-2">
      {state?.error && (
        <div className="sm:col-span-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
          {state.error}
        </div>
      )}
      {state?.ok && <div className="sm:col-span-2 text-sm text-emerald-600 dark:text-emerald-400">Template created.</div>}
      <input name="name" required placeholder="Name (e.g. Minecraft Paper)" className={inputClass} />
      <input name="slug" required placeholder="slug (e.g. paper)" pattern="[a-z0-9-]+" className={inputClass} />
      <input name="category" placeholder="Category (game, bot, web…)" className={inputClass} />
      <input name="image" required placeholder="Docker image (e.g. itzg/minecraft-server)" className={inputClass} />
      <input name="startupCommand" placeholder="Startup command" className={`${inputClass} sm:col-span-2 font-mono text-xs`} />
      <input name="minMemoryMb" type="number" placeholder="Min RAM MiB" defaultValue={512} className={inputClass} />
      <input name="recommendedMemoryMb" type="number" placeholder="Recommended RAM MiB" defaultValue={2048} className={inputClass} />
      <input name="minDiskMb" type="number" placeholder="Min disk MiB" defaultValue={1024} className={inputClass} />
      <input name="description" placeholder="Description" className={inputClass} />
      <div className="sm:col-span-2">
        <button type="submit" disabled={pending} className={btnPrimary}>{pending ? "…" : "Create template"}</button>
      </div>
    </form>
  );
}
