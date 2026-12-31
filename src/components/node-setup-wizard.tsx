"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, Plus } from "lucide-react";
import { createNode, createLocalNode } from "@/lib/actions/admin";
import { inputClass, btnPrimary, btnSecondary } from "@/components/ui";

const STEPS = ["Node name", "Connection", "Location", "Create"];

export function NodeSetupWizard() {
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [host, setHost] = useState("");
  const [port, setPort] = useState("8080");
  const [scheme, setScheme] = useState<"http" | "https">("http");
  const [location, setLocation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ secret: string; nodeName: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();
  const [localPending, startLocal] = useTransition();
  const router = useRouter();

  const canNext =
    step === 0 ? name.trim().length > 0
    : step === 1 ? host.trim().length > 0 && (/^\d{0,5}$/.test(port) || port === "")
    : true;

  const next = () => {
    setError(null);
    if (step < STEPS.length - 1) setStep(step + 1);
  };

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const res = await createNode({
        name: name.trim(),
        host: host.trim(),
        port: port.trim(),
        scheme,
        location: location.trim(),
      });
      if (!res.ok || !res.secret) {
        setError(res.error ?? "Failed to create node");
        return;
      }
      setResult({ secret: res.secret, nodeName: name.trim() });
      router.refresh();
    });
  };

  const reset = () => {
    setStep(0);
    setName("");
    setHost("");
    setPort("8080");
    setScheme("http");
    setLocation("");
    setError(null);
    setResult(null);
    setCopied(false);
  };

  const envSnippet = result
    ? [
        `PANEL_URL=${typeof window !== "undefined" ? window.location.origin : ""}`,
        `NODE_SECRET=${result.secret}`,
        `NODE_NAME=${result.nodeName}`,
        `AGENT_PORT=${port.trim() || "8080"}`,
      ].join("\n")
    : "";

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  if (result) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3">
          <div className="flex items-center gap-2 font-medium text-emerald-600 dark:text-emerald-400">
            <Check className="h-4 w-4" /> Node &quot;{result.nodeName}&quot; created
          </div>
          <p className="mt-1 text-sm text-muted">
            Put this token in the node&apos;s agent environment file, then start the agent — it will connect to the panel automatically.
          </p>
        </div>

        <div>
          <div className="mb-1 text-xs font-medium text-muted">NODE_SECRET</div>
          <div className="flex gap-2">
            <code className="flex-1 break-all rounded-lg bg-black/40 px-3 py-2 font-mono text-xs">{result.secret}</code>
            <button onClick={() => copy(result.secret)} className={btnSecondary} title="Copy token">
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div>
          <div className="mb-1 text-xs font-medium text-muted">Agent .env (e.g. /etc/outbackservers-agent.env)</div>
          <div className="relative">
            <pre className="overflow-x-auto rounded-lg bg-black/40 p-3 font-mono text-xs text-emerald-300">{envSnippet}</pre>
            <button
              onClick={() => copy(envSnippet)}
              className="absolute right-2 top-2 rounded-md border border-border bg-card p-1.5 text-muted hover:text-foreground"
              title="Copy .env"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        <p className="text-xs text-muted">
          The node shows <strong>Awaiting first heartbeat</strong> until the agent starts and reports in — usually within 30 seconds of install.
        </p>

        <div className="flex gap-2">
          <button onClick={reset} className={btnSecondary}>
            <Plus className="h-4 w-4" /> Add another node
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* step indicator */}
      <div className="flex items-center gap-2">
        {STEPS.map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            <div
              className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                i < step ? "bg-emerald-500/20 text-emerald-500" : i === step ? "bg-accent text-accent-foreground" : "bg-border/50 text-muted"
              }`}
            >
              {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </div>
            <span className={`text-xs ${i === step ? "font-medium text-foreground" : "text-muted"}`}>{s}</span>
            {i < STEPS.length - 1 && <div className="mx-1 h-px w-6 bg-border" />}
          </div>
        ))}
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {step === 0 && (
        <div>
          <label className="mb-1 block text-sm font-medium">Node name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && canNext && next()}
            placeholder="e.g. eu-1, us-west, home-lab"
            maxLength={64}
            autoFocus
            className={inputClass}
          />
          <p className="mt-1 text-xs text-muted">A friendly name to identify this machine in the panel.</p>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-sm font-medium">Node IP / hostname</label>
            <input
              value={host}
              onChange={(e) => setHost(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && canNext && next()}
              placeholder="e.g. 14.1.71.148 or node1.example.com"
              className={inputClass}
              autoFocus
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium">Agent port</label>
              <input
                value={port}
                onChange={(e) => setPort(e.target.value.replace(/\D/g, "").slice(0, 5))}
                onKeyDown={(e) => e.key === "Enter" && canNext && next()}
                placeholder="8080"
                inputMode="numeric"
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Scheme</label>
              <select value={scheme} onChange={(e) => setScheme(e.target.value as "http" | "https")} className={inputClass}>
                <option value="http">http</option>
                <option value="https">https (TLS)</option>
              </select>
            </div>
          </div>
          <p className="text-xs text-muted">
            The port the node agent listens on (<code>AGENT_PORT</code>). Default is 8080.
          </p>
        </div>
      )}

      {step === 2 && (
        <div>
          <label className="mb-1 block text-sm font-medium">Location / region</label>
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && next()}
            placeholder="e.g. Frankfurt, Germany or us-east"
            maxLength={128}
            autoFocus
            className={inputClass}
          />
          <p className="mt-1 text-xs text-muted">Shown to customers when picking a server location. Optional.</p>
        </div>
      )}

      {step === 3 && (
        <div className="rounded-lg border border-border bg-border/20 p-4">
          <h3 className="mb-3 text-sm font-semibold">Review</h3>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Name</dt><dd className="font-medium">{name}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Address</dt><dd className="font-mono text-xs">{scheme}://{host}{port ? `:${port}` : ""}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Location</dt><dd>{location || "—"}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-muted">
            Clicking <strong>Add node</strong> generates a secret token. You&apos;ll paste it into the node&apos;s agent
            environment file to connect it.
          </p>
        </div>
      )}

      <div className="flex items-center justify-between">
        <button
          onClick={() => (step === 0 ? undefined : setStep(step - 1))}
          disabled={step === 0 || pending}
          className={btnSecondary}
        >
          Back
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={localPending}
            className="text-xs text-muted hover:text-foreground"
            onClick={() =>
              startLocal(async () => {
                setError(null);
                const res = await createLocalNode();
                if (res.ok && res.secret) setResult({ secret: res.secret, nodeName: "Local Node (this PC)" });
                else setError(res.error ?? "Failed");
                router.refresh();
              })
            }
          >
            {localPending ? "…" : "or add local node (this PC)"}
          </button>
          {step < STEPS.length - 1 ? (
            <button onClick={next} disabled={!canNext} className={btnPrimary}>
              Next
            </button>
          ) : (
            <button onClick={submit} disabled={pending} className={btnPrimary}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              {pending ? "Creating…" : "Add node"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
