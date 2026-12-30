"use client";

import { useTransition } from "react";
import { approvePluginSubmission, rejectPluginSubmission } from "@/lib/actions/plugins";
import { btnPrimary, btnDanger, btnGhost } from "@/components/ui";

export function SubmissionActions({ id }: { id: string }) {
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex gap-2">
      <button
        type="button"
        disabled={pending}
        className={btnPrimary}
        onClick={() => {
          if (!confirm("Approve and install this plugin? It will go live immediately.")) return;
          startTransition(async () => {
            await approvePluginSubmission(id);
          });
        }}
      >
        Approve &amp; install
      </button>
      <button
        type="button"
        disabled={pending}
        className={btnDanger}
        onClick={() => {
          if (!confirm("Reject and delete this submission?")) return;
          startTransition(async () => {
            await rejectPluginSubmission(id);
          });
        }}
      >
        Reject
      </button>
    </div>
  );
}

export function MarketplaceLink() {
  return (
    <a href="/admin/plugins/marketplace" className={btnGhost}>
      Open marketplace
    </a>
  );
}
