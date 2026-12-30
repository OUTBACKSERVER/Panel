"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { ShieldCheck, ShieldOff, Copy, Check } from "lucide-react";
import {
  beginTwoFactorSetup,
  confirmTwoFactor,
  disableTwoFactor,
  regenerateBackupCodes,
  type TwoFactorResult,
} from "@/lib/actions/twofactor";
import { useActionState } from "react";
import { inputClass, btnPrimary, btnSecondary, btnDanger } from "@/components/ui";

type Setup = { secret: string; otpauthUrl: string } | null;

export function TwoFactorCard({ enabled }: { enabled: boolean }) {
  const [setup, setSetup] = useState<Setup>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const [confirmState, confirmAction, confirmPending] = useActionState<TwoFactorResult | null, FormData>(async (prev, fd) => {
    const res = await confirmTwoFactor(prev, fd);
    if (res.ok && res.backupCodes) setBackupCodes(res.backupCodes);
    return res;
  }, null);

  const [disableState, disableAction, disablePending] = useActionState<TwoFactorResult | null, FormData>(disableTwoFactor, null);

  useEffect(() => {
    if (setup) {
      QRCode.toDataURL(setup.otpauthUrl, { width: 192, margin: 1 })
        .then(setQr)
        .catch(() => setQr(null));
    }
  }, [setup]);

  const startSetup = () => {
    setError(null);
    startTransition(async () => {
      const res = await beginTwoFactorSetup();
      if (res.ok && res.secret && res.otpauthUrl) setSetup({ secret: res.secret, otpauthUrl: res.otpauthUrl });
      else setError(res.error ?? "Setup failed");
    });
  };

  const copyCodes = () => {
    if (!backupCodes) return;
    navigator.clipboard.writeText(backupCodes.join("\n")).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  if (backupCodes) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-400">
          Two-factor authentication is now <strong>enabled</strong>. Save these backup codes somewhere safe — each can be used once if you lose your authenticator.
        </div>
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-black/40 p-4 font-mono text-sm sm:grid-cols-5">
          {backupCodes.map((c) => (
            <div key={c} className="text-center">{c}</div>
          ))}
        </div>
        <div className="flex gap-2">
          <button onClick={copyCodes} className={btnSecondary}>
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied" : "Copy codes"}
          </button>
          <button onClick={() => { setBackupCodes(null); router.refresh(); }} className={btnPrimary}>
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        {enabled ? (
          <ShieldCheck className="h-5 w-5 text-emerald-500" />
        ) : (
          <ShieldOff className="h-5 w-5 text-muted" />
        )}
        <div className="text-sm">
          {enabled ? (
            <span className="font-medium text-emerald-600 dark:text-emerald-400">Enabled</span>
          ) : (
            <span className="text-muted">Not enabled</span>
          )}
        </div>
      </div>

      {!enabled && !setup && (
        <button onClick={startSetup} disabled={pending} className={btnPrimary}>
          {pending ? "Preparing…" : "Enable two-factor authentication"}
        </button>
      )}

      {error && <div className="text-sm text-red-500">{error}</div>}

      {setup && !enabled && (
        <div className="space-y-4">
          <p className="text-sm text-muted">
            Scan this QR code with your authenticator app (Aegis, Authy, 1Password, etc.), or enter the secret manually.
          </p>
          {qr && <img src={qr} alt="TOTP QR code" className="rounded-lg border border-border bg-white p-2" />}
          <div className="rounded-lg border border-border bg-black/40 p-3 font-mono text-xs break-all">
            {setup.secret}
          </div>
          <form action={confirmAction} className="flex items-end gap-3">
            {confirmState?.error && (
              <div className="w-full rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
                {confirmState.error}
              </div>
            )}
            <input name="token" inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" className={`${inputClass} font-mono`} required />
            <button type="submit" disabled={confirmPending} className={btnPrimary}>
              {confirmPending ? "Verifying…" : "Verify & enable"}
            </button>
          </form>
        </div>
      )}

      {enabled && (
        <div className="space-y-4 border-t border-border pt-4">
          <RegenerateCodes />
          <form action={disableAction} className="flex flex-wrap items-end gap-3">
            {(disableState?.error ?? confirmState?.error) && (
              <div className="w-full rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
                {disableState?.error}
              </div>
            )}
            <input name="password" type="password" placeholder="Current password" autoComplete="current-password" className={`${inputClass} max-w-48`} required />
            <input name="token" inputMode="numeric" autoComplete="one-time-code" placeholder="Authenticator code" className={`${inputClass} max-w-40 font-mono`} required />
            <button type="submit" disabled={disablePending} className={btnDanger}>
              {disablePending ? "…" : "Disable 2FA"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

function RegenerateCodes() {
  const [state, setState] = useState<TwoFactorResult | null>(null);
  const [password, setPassword] = useState("");
  const [pending, startTransition] = useTransition();
  const [codes, setCodes] = useState<string[] | null>(null);

  if (codes) {
    return (
      <div className="space-y-3">
        <div className="text-sm font-medium">New backup codes — save them now:</div>
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-black/40 p-4 font-mono text-sm sm:grid-cols-5">
          {codes.map((c) => <div key={c} className="text-center">{c}</div>)}
        </div>
        <button onClick={() => setCodes(null)} className={btnSecondary}>Done</button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      <input
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Password to regenerate codes"
        autoComplete="current-password"
        className={`${inputClass} max-w-56`}
      />
      <button
        disabled={pending || !password}
        className={btnSecondary}
        onClick={() =>
          startTransition(async () => {
            const res = await regenerateBackupCodes(password);
            if (res.ok && res.backupCodes) setCodes(res.backupCodes);
            else setState(res);
          })
        }
      >
        {pending ? "…" : "Regenerate backup codes"}
      </button>
      {state?.error && <span className="text-xs text-red-500">{state.error}</span>}
    </div>
  );
}
