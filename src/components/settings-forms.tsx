"use client";

import { useActionState } from "react";
import { savePanelSettings, saveSmtpSettings, type SettingsResult } from "@/lib/actions/settings";
import { inputClass, btnPrimary } from "@/components/ui";

function FormStatus({ state }: { state: SettingsResult | null }) {
  if (!state) return null;
  return state.ok ? (
    <p className="text-sm text-emerald-600 dark:text-emerald-400">Saved.</p>
  ) : (
    <p className="text-sm text-red-500">{state.error}</p>
  );
}

export function PanelSettingsForm({ defaults }: { defaults: { name: string; tagline: string } }) {
  const [state, formAction, pending] = useActionState<SettingsResult | null, FormData>(savePanelSettings, null);
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-2">
      <div>
        <label className="mb-1 block text-xs font-medium text-muted">Panel name</label>
        <input name="panelName" required maxLength={60} defaultValue={defaults.name} className={inputClass} />
      </div>
      <div>
        <label className="mb-1 block text-xs font-medium text-muted">Tagline</label>
        <input name="panelTagline" maxLength={200} defaultValue={defaults.tagline} className={inputClass} placeholder="Game server hosting" />
      </div>
      <div className="sm:col-span-2 flex items-center gap-3">
        <button type="submit" disabled={pending} className={btnPrimary}>{pending ? "Saving…" : "Save branding"}</button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}

export function SmtpSettingsForm({ defaults }: {
  defaults: { enabled: boolean; host: string; port: string; user: string; pass: string; from: string };
}) {
  const [state, formAction, pending] = useActionState<SettingsResult | null, FormData>(saveSmtpSettings, null);
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-2">
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="smtpEnabled" defaultChecked={defaults.enabled} className="h-4 w-4 accent-teal-600" />
        Enable outgoing email
      </label>
      <div>
        <label className="mb-1 block text-xs font-medium text-muted">SMTP host</label>
        <input name="smtpHost" maxLength={255} defaultValue={defaults.host} className={inputClass} placeholder="smtp.example.com" />
      </div>
      <div>
        <label className="mb-1 block text-xs font-medium text-muted">Port</label>
        <input name="smtpPort" maxLength={10} defaultValue={defaults.port} className={inputClass} placeholder="587" />
      </div>
      <div>
        <label className="mb-1 block text-xs font-medium text-muted">Username</label>
        <input name="smtpUser" maxLength={255} defaultValue={defaults.user} className={inputClass} autoComplete="off" />
      </div>
      <div>
        <label className="mb-1 block text-xs font-medium text-muted">Password</label>
        <input name="smtpPass" type="password" maxLength={500} defaultValue={defaults.pass} className={inputClass} autoComplete="new-password" placeholder="Leave blank to keep current" />
      </div>
      <div className="sm:col-span-2">
        <label className="mb-1 block text-xs font-medium text-muted">From address</label>
        <input name="smtpFrom" maxLength={255} defaultValue={defaults.from} className={inputClass} placeholder="OutbackServers <noreply@example.com>" />
      </div>
      <div className="sm:col-span-2 flex items-center gap-3">
        <button type="submit" disabled={pending} className={btnPrimary}>{pending ? "Saving…" : "Save email settings"}</button>
        <FormStatus state={state} />
      </div>
      <p className="text-xs text-muted sm:col-span-2">
        Credentials are stored in the panel database (admin-only). Password is write-only — submit blank to keep the existing one.
      </p>
    </form>
  );
}
