"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save, Trash2 } from "lucide-react";
import {
  serverAction,
  updateServerSettings,
  changeServerSoftware,
} from "@/lib/actions/servers";
import { btnDanger, btnPrimary, Card, inputClass } from "@/components/ui";

const SOFTWARE_OPTIONS = [
  ["VANILLA", "Vanilla"],
  ["PAPER", "Paper"],
  ["PURPUR", "Purpur"],
  ["SPIGOT", "Spigot"],
  ["FABRIC", "Fabric"],
  ["FORGE", "Forge"],
  ["NEOFORGE", "NeoForge"],
  ["QUILT", "Quilt"],
] as const;

const VERSION_SUGGESTIONS = [
  "1.20.1", "1.20.2", "1.20.4", "1.20.6",
  "1.21.1", "1.21.3", "1.21.4", "1.21.5", "1.21.6", "1.21.8", "1.21.11",
  "26.1", "26.2", "26.3", "26.4", "26.4.1",
];

export function ServerSettings({
  serverId,
  initial,
  canManage,
  software,
}: {
  serverId: string;
  initial: { name: string; description: string; crashRecovery: boolean };
  canManage: boolean;
  software?: { gameSlug: string | null; current: string | null; version: string | null };
}) {
  const isMinecraftJava = software?.gameSlug === "minecraft-java";
  const [swType, setSwType] = useState(software?.current ?? "PAPER");
  const [swVersion, setSwVersion] = useState(software?.version ?? "1.20.1");
  const [swPending, setSwPending] = useState(false);
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [crashRecovery, setCrashRecovery] = useState(initial.crashRecovery);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        setNotice("Saved.");
        router.refresh();
      } else {
        setError(res.error ?? "Save failed");
      }
    });
  };

  const dirty =
    name !== initial.name ||
    description !== initial.description ||
    crashRecovery !== initial.crashRecovery;

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-600 dark:text-emerald-400">
          {notice}
        </div>
      )}

      <Card>
        <h2 className="mb-4 font-semibold">General</h2>
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-sm text-muted">Server name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!canManage || pending}
              maxLength={64}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-muted">Description</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={!canManage || pending}
              maxLength={500}
              placeholder="Optional note shown to you"
              className={inputClass}
            />
          </div>
          <label className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={crashRecovery}
              onChange={(e) => setCrashRecovery(e.target.checked)}
              disabled={!canManage || pending}
              className="h-4 w-4 accent-accent"
            />
            <span>
              Crash recovery
              <span className="block text-xs text-muted">Automatically restart the server if it crashes.</span>
            </span>
          </label>
          {canManage && (
            <button
              disabled={pending || !dirty}
              onClick={() =>
                run(() => updateServerSettings(serverId, { name, description, crashRecovery }))
              }
              className={btnPrimary}
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save changes
            </button>
          )}
        </div>
      </Card>

      {isMinecraftJava && software && (
        <Card>
          <h2 className="mb-1 font-semibold">Server software</h2>
          <p className="mb-4 text-sm text-muted">
            Switch between Minecraft Java loaders (Paper, Fabric, Forge…). The container is recreated with the
            new software — your world, plugins, and mods folders are kept. The server restarts automatically.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm text-muted">Software</label>
              <select
                value={swType}
                onChange={(e) => setSwType(e.target.value)}
                disabled={!canManage || pending || swPending}
                className={inputClass}
              >
                {SOFTWARE_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm text-muted">Minecraft version</label>
              <select
                value={swVersion}
                onChange={(e) => setSwVersion(e.target.value)}
                disabled={!canManage || pending || swPending}
                className={inputClass}
              >
                {!VERSION_SUGGESTIONS.includes(swVersion) && swVersion && (
                  <option value={swVersion}>{swVersion} (current)</option>
                )}
                {VERSION_SUGGESTIONS.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>
          </div>
          {canManage && (
            <button
              disabled={pending || swPending}
              onClick={() => {
                setError(null);
                setNotice(null);
                setSwPending(true);
                startTransition(async () => {
                  const res = await changeServerSoftware(serverId, swType, swVersion);
                  setSwPending(false);
                  if (res.ok) {
                    setNotice(`Switching to ${swType} ${swVersion} — the server is restarting.`);
                    router.refresh();
                  } else {
                    setError(res.error ?? "Software change failed");
                  }
                });
              }}
              className={`${btnPrimary} mt-4`}
            >
              {swPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {swPending ? "Applying…" : "Change software"}
            </button>
          )}
        </Card>
      )}

      {canManage && (
        <Card className="border-red-500/30">
          <h2 className="mb-1 font-semibold text-red-500">Danger zone</h2>
          <p className="mb-4 text-sm text-muted">
            Permanently delete this server, its files, and its snapshots on the node.
          </p>
          <button
            disabled={pending}
            onClick={() => {
              if (confirm(`Permanently delete "${initial.name}"? This cannot be undone.`)) {
                run(() => serverAction(serverId, "delete"));
              }
            }}
            className={btnDanger}
          >
            <Trash2 className="h-4 w-4" /> Delete server
          </button>
        </Card>
      )}
    </div>
  );
}
