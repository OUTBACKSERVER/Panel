"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { togglePlugin } from "@/lib/actions/plugins";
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
