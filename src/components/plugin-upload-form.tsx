"use client";

import { useState, useTransition } from "react";
import { uploadPlugin } from "@/lib/actions/marketplace";
import { btnPrimary, inputClass } from "@/components/ui";

export function PluginUploadForm() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div>
      <button type="button" onClick={() => setOpen((o) => !o)} className={btnPrimary}>
        {open ? "Close upload form" : "Upload a plugin (.zip)"}
      </button>

      {open && (
        <form
          className="mt-4 space-y-3 rounded-lg border border-border bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            setDone(null);
            const fd = new FormData(e.currentTarget);
            startTransition(async () => {
              const res = await uploadPlugin(fd);
              if (res.ok) {
                setDone(`Submitted — an admin will review it shortly.`);
                setFileName(null);
                (e.target as HTMLFormElement).reset();
              } else {
                setError(res.error ?? "Upload failed");
              }
            });
          }}
        >
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Plugin zip</label>
            <input
              type="file"
              name="file"
              accept=".zip"
              required
              className={`${inputClass} file:mr-3 file:rounded file:border-0 file:bg-border/50 file:px-3 file:py-1 file:text-xs file:text-foreground`}
              onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
            />
            {fileName && <p className="mt-1 text-xs text-muted">{fileName}</p>}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Description (optional override)</label>
            <input name="description" maxLength={300} className={inputClass} placeholder="What does it do?" />
          </div>
          <p className="text-xs text-muted">
            The zip must contain <code>plugin.json</code> and <code>index.js</code> (Plugin Studio downloads are ready
            to upload). Submissions are <strong>not live until an admin approves them</strong>. Max 2MB.
          </p>
          {error && <p className="text-sm text-red-500">{error}</p>}
          {done && <p className="text-sm text-emerald-500">{done}</p>}
          <button type="submit" disabled={pending} className={btnPrimary}>
            {pending ? "Uploading…" : "Submit for review"}
          </button>
        </form>
      )}
    </div>
  );
}
