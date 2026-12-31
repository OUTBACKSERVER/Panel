"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { togglePlugin, uninstallPlugin } from "@/lib/actions/plugins";
import { btnSecondary } from "@/components/ui";

export function PluginToggle({ dir, enabled }: { dir: string; enabled: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button
      disabled={pending}
      onClick={() => start(async () => { await togglePlugin(dir, !enabled); router.refresh(); })}
      className={btnSecondary}
    >
      {enabled ? "Enabled — click to disable" : "Disabled — click to enable"}
    </button>
  );
}

export function PluginRemove({ dir, name }: { dir: string; name: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button
      disabled={pending}
      onClick={() => {
        if (!confirm(`Uninstall "${name}"? This deletes the plugin files and cannot be undone.`)) return;
        start(async () => { await uninstallPlugin(dir); router.refresh(); });
      }}
      className="rounded-md border border-red-500/40 px-3 py-1.5 text-sm text-red-400 transition-colors hover:bg-red-500/10 disabled:opacity-50"
    >
      {pending ? "Removing…" : "Remove"}
    </button>
  );
}
