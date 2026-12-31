"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { savePluginConfig } from "@/lib/actions/plugins";
import { btnPrimary, inputClass } from "@/components/ui";
import type { ConfigField } from "@/lib/plugins";

interface GameOption {
  slug: string;
  name: string;
}

function initialValues(fields: ConfigField[], saved: Record<string, unknown>) {
  const v: Record<string, unknown> = {};
  for (const f of fields) {
    if (saved[f.key] !== undefined) v[f.key] = saved[f.key];
    else if (f.defaultValue !== undefined) v[f.key] = f.defaultValue;
    else if (f.type === "games") v[f.key] = [];
    else if (f.type === "boolean") v[f.key] = false;
    else v[f.key] = "";
  }
  return v;
}

export function PluginConfigForm({
  dir,
  fields,
  savedConfig,
  games,
}: {
  dir: string;
  fields: ConfigField[];
  savedConfig: Record<string, unknown>;
  games: GameOption[];
}) {
  const [values, setValues] = useState<Record<string, unknown>>(() => initialValues(fields, savedConfig));
  const [json, setJson] = useState(JSON.stringify(savedConfig, null, 2));
  const [useJson, setUseJson] = useState(fields.length === 0);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const set = (key: string, value: unknown) => setValues((v) => ({ ...v, [key]: value }));

  const submit = (payload: string) => {
    setMessage(null);
    start(async () => {
      const res = await savePluginConfig(dir, payload);
      setMessage(res.ok ? { ok: true, text: "Config saved." } : { ok: false, text: res.error ?? "Save failed" });
      if (res.ok) router.refresh();
    });
  };

  const renderField = (f: ConfigField) => {
    const val = values[f.key];
    return (
      <div key={f.key} className="space-y-1.5">
        <label className="block text-sm font-medium">{f.label}</label>
        {f.description && <p className="text-xs text-muted">{f.description}</p>}
        {f.type === "boolean" ? (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={val === true}
              onChange={(e) => set(f.key, e.target.checked)}
              className="h-4 w-4 accent-[var(--brand)]"
            />
            {val === true ? "On" : "Off"}
          </label>
        ) : f.type === "select" ? (
          <select
            value={String(val ?? "")}
            onChange={(e) => set(f.key, e.target.value)}
            className={inputClass}
          >
            <option value="">— select —</option>
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        ) : f.type === "games" ? (
          <div className="space-y-1 rounded-md border border-border p-3">
            {games.length === 0 && <p className="text-xs text-muted">No games found in the panel database.</p>}
            {games.map((g) => {
              const selected = Array.isArray(val) && (val as string[]).includes(g.slug);
              return (
                <label key={g.slug} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={(e) =>
                      set(f.key, e.target.checked
                        ? [...(Array.isArray(val) ? (val as string[]) : []), g.slug]
                        : (Array.isArray(val) ? (val as string[]) : []).filter((s) => s !== g.slug))
                    }
                    className="h-4 w-4 accent-[var(--brand)]"
                  />
                  {g.name} <span className="font-mono text-xs text-muted">{g.slug}</span>
                </label>
              );
            })}
          </div>
        ) : f.type === "textarea" ? (
          <textarea
            value={String(val ?? "")}
            onChange={(e) => set(f.key, e.target.value)}
            rows={4}
            className={`${inputClass} font-mono text-xs`}
          />
        ) : f.type === "number" ? (
          <input
            type="number"
            value={val === "" || val === undefined ? "" : Number(val)}
            onChange={(e) => set(f.key, e.target.value === "" ? "" : Number(e.target.value))}
            className={inputClass}
          />
        ) : (
          <input
            type="text"
            value={String(val ?? "")}
            onChange={(e) => set(f.key, e.target.value)}
            className={inputClass}
          />
        )}
      </div>
    );
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(useJson ? json : JSON.stringify(values));
      }}
      className="space-y-4"
    >
      {fields.length > 0 && (
        <label className="flex items-center gap-2 text-xs text-muted">
          <input type="checkbox" checked={useJson} onChange={(e) => setUseJson(e.target.checked)} className="h-3.5 w-3.5" />
          Edit as raw JSON instead
        </label>
      )}

      {useJson ? (
        <textarea
          value={json}
          onChange={(e) => setJson(e.target.value)}
          spellCheck={false}
          rows={14}
          className="w-full rounded-md border border-border bg-background p-3 font-mono text-xs outline-none focus:border-brand"
        />
      ) : (
        <div className="space-y-4">{fields.map(renderField)}</div>
      )}

      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? "Saving…" : "Save config"}
        </button>
        {message && (
          <span className={`text-sm ${message.ok ? "text-green-500" : "text-red-500"}`}>{message.text}</span>
        )}
      </div>
    </form>
  );
}
