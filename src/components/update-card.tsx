"use client";

import { useState, useTransition } from "react";
import { checkUpdates, installUpdate } from "@/lib/actions/updates";
import { Card, btnPrimary, btnSecondary } from "@/components/ui";

type Status = {
  ok: boolean;
  isGitRepo: boolean;
  current: string;
  latest: string;
  behind: number;
  latestSubject: string;
  error?: string;
} | null;

export function UpdateCard() {
  const [status, setStatus] = useState<Status>(null);
  const [log, setLog] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const check = () =>
    start(async () => {
      setMsg(null);
      setLog(null);
      const s = await checkUpdates();
      setStatus(s);
      if (!s.ok) setMsg(s.error ?? "Check failed.");
    });

  const apply = () =>
    start(async () => {
      setMsg(null);
      const r = await installUpdate();
      setLog(r.log.slice(-3000));
      if (r.restarting) {
        setMsg("Update installed — restarting now. Back in a few seconds on the new version.");
      } else {
        setMsg(r.error ?? "Update failed — see log below.");
      }
    });

  return (
    <Card className="p-5">
      <h2 className="font-semibold">Updates</h2>
      <p className="mt-1 text-sm text-muted">
        Pull the latest version from GitHub, install dependencies and rebuild — then auto-restart.
      </p>
      <div className="mt-4 flex items-center gap-3">
        <button type="button" onClick={check} disabled={pending} className={btnSecondary}>
          {pending ? "Working…" : "Check for updates"}
        </button>
        {status?.ok && status.behind > 0 && (
          <button type="button" onClick={apply} disabled={pending} className={btnPrimary}>
            Update & restart
          </button>
        )}
      </div>

      {status?.ok && (
        <p className="mt-3 text-sm text-muted">
          {status.behind > 0 ? (
            <>
              <span className="font-medium text-amber-600 dark:text-amber-400">{status.behind} update{status.behind === 1 ? "" : "s"} available</span>
              {" — "}{status.latestSubject} ({status.current} → {status.latest})
            </>
          ) : (
            <>You're on the latest version ({status.current}).</>
          )}
        </p>
      )}
      {msg && <p className="mt-2 text-sm text-muted">{msg}</p>}
      {log && (
        <pre className="mt-3 max-h-56 overflow-auto rounded-lg border border-border bg-muted/40 p-3 text-[11px] leading-relaxed">{log}</pre>
      )}
    </Card>
  );
}
