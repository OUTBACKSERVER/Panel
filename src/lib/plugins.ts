import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import util from "node:util";
import { prisma } from "@/lib/prisma";

const PLUGINS_DIR = path.join(process.cwd(), "plugins");
const STATE_FILE = path.join(PLUGINS_DIR, ".state.json");
const UPLOADS_FILE = path.join(PLUGINS_DIR, ".uploads.json");

const ALLOWED_PERMISSIONS = new Set(["panel.read", "panel.write", "notify", "http", "files"]);
const MAX_CODE_BYTES = 200 * 1024;

interface UploadRecord {
  authorId: string;
  approved: boolean;
}

function readUploads(): Record<string, UploadRecord> {
  try {
    return JSON.parse(readFileSync(UPLOADS_FILE, "utf8")) as Record<string, UploadRecord>;
  } catch {
    return {};
  }
}

function writeUploads(u: Record<string, UploadRecord>) {
  try {
    writeFileSync(UPLOADS_FILE, JSON.stringify(u, null, 2));
  } catch {
    // ignore
  }
}

export interface PluginInfo {
  id: string;
  name: string;
  version: string;
  description: string;
  permissions: string[];
  enabled: boolean;
  dir: string;
  nav: { label: string; page: string }[];
  uploaded: boolean;
  authorId: string | null;
  pending: boolean;
}

function readState(): Record<string, boolean> {
  try {
    return JSON.parse(readFileSync(STATE_FILE, "utf8")) as Record<string, boolean>;
  } catch {
    return {};
  }
}

function writeState(state: Record<string, boolean>) {
  try {
    writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
  } catch {
    // ignore
  }
}

export function listPlugins(): PluginInfo[] {
  if (!existsSync(PLUGINS_DIR)) return [];
  const state = readState();
  const uploads = readUploads();
  const out: PluginInfo[] = [];
  for (const entry of readdirSync(PLUGINS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(PLUGINS_DIR, entry.name);
    const manifestPath = path.join(dir, "plugin.json");
    if (!existsSync(manifestPath)) continue;
    try {
      const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
      const upload = uploads[entry.name];
      const approved = upload?.approved === true;
      out.push({
        id: String(manifest.id ?? entry.name),
        name: String(manifest.name ?? entry.name),
        version: String(manifest.version ?? "0.0.0"),
        description: String(manifest.description ?? ""),
        permissions: Array.isArray(manifest.permissions)
          ? manifest.permissions.map((p) =>
              typeof p === "string"
                ? p
                : typeof p === "object" && p !== null
                  ? `${String((p as { category?: unknown }).category ?? "")}.${String((p as { key?: unknown }).key ?? "")}`
                  : String(p),
            )
          : [],
        enabled: state[entry.name] !== false && (upload ? upload.approved === true : true),
        dir: entry.name,
        nav: Array.isArray((manifest.ui as { nav?: unknown[] } | undefined)?.nav)
          ? ((manifest.ui as { nav: { label?: unknown; page?: unknown }[] }).nav)
              .filter((n) => typeof n?.label === "string" && typeof n?.page === "string")
              .map((n) => ({ label: String(n.label), page: String(n.page) }))
          : [],
        uploaded: upload !== undefined,
        authorId: upload?.authorId ?? null,
        pending: upload !== undefined && upload.approved !== true,
      });
    } catch {
      // skip malformed manifests
    }
  }
  return out;
}

export function listSubmissions(): PluginSubmission[] {
  return readSubmissions();
}

export function readSubmissionCode(id: string): { manifest: Record<string, unknown>; code: string } | null {
  if (!/^[a-z0-9-]+$/i.test(id)) return null;
  const dir = path.join(SUBMISSIONS_DIR, id);
  if (!existsSync(dir)) return null;
  try {
    return {
      manifest: JSON.parse(readFileSync(path.join(dir, "plugin.json"), "utf8")) as Record<string, unknown>,
      code: readFileSync(path.join(dir, "index.js"), "utf8"),
    };
  } catch {
    return null;
  }
}

export async function setPluginEnabled(dir: string, enabled: boolean) {
  const state = readState();
  state[dir] = enabled;
  writeState(state);
  if (enabled) {
    const uploads = readUploads();
    if (uploads[dir] && !uploads[dir].approved) {
      uploads[dir].approved = true;
      writeUploads(uploads);
    }
  }
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "plugin";
}

function normPerm(p: unknown): string | null {
  const s = typeof p === "string" ? p : typeof p === "object" && p !== null
    ? `${String((p as { category?: unknown }).category ?? "")}.${String((p as { key?: unknown }).key ?? "")}`
    : "";
  return ALLOWED_PERMISSIONS.has(s) ? s : null;
}

const SUBMISSIONS_DIR = path.join(PLUGINS_DIR, ".submissions");

export interface PluginSubmission {
  id: string;
  name: string;
  description: string;
  version: string;
  permissions: string[];
  authorId: string;
  createdAt: string;
  nav: { label: string; page: string }[];
}

interface SubmissionMeta {
  authorId: string;
  createdAt: string;
}

function readSubmissions(): PluginSubmission[] {
  if (!existsSync(SUBMISSIONS_DIR)) return [];
  const out: PluginSubmission[] = [];
  for (const entry of readdirSync(SUBMISSIONS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    try {
      const meta = JSON.parse(readFileSync(path.join(SUBMISSIONS_DIR, entry.name, "meta.json"), "utf8")) as SubmissionMeta;
      const manifest = JSON.parse(readFileSync(path.join(SUBMISSIONS_DIR, entry.name, "plugin.json"), "utf8")) as Record<string, unknown>;
      out.push({
        id: entry.name,
        name: String(manifest.name ?? entry.name),
        description: String(manifest.description ?? ""),
        version: String(manifest.version ?? "0.0.0"),
        permissions: Array.isArray(manifest.permissions) ? manifest.permissions.map(String) : [],
        authorId: meta.authorId,
        createdAt: meta.createdAt,
        nav: Array.isArray((manifest.ui as { nav?: { label?: unknown; page?: unknown }[] } | undefined)?.nav)
          ? ((manifest.ui as { nav: { label?: unknown; page?: unknown }[] }).nav)
              .filter((n) => typeof n?.label === "string" && typeof n?.page === "string")
              .map((n) => ({ label: String(n.label), page: String(n.page) }))
          : [],
      });
    } catch {
      // skip malformed submissions
    }
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function buildCleanManifest(opts: {
  name: string;
  description: string;
  manifest: Record<string, unknown>;
  dir: string;
}) {
  const manifest = opts.manifest && typeof opts.manifest === "object" ? opts.manifest : {};
  const nav = Array.isArray((manifest.ui as { nav?: unknown[] } | undefined)?.nav)
    ? (manifest.ui as { nav: unknown[] }).nav
        .filter((n): n is { label: string; page: string } =>
          typeof n === "object" && n !== null &&
          typeof (n as { label?: unknown }).label === "string" &&
          typeof (n as { page?: unknown }).page === "string" &&
          /^[a-z0-9][a-z0-9/_-]{0,60}$/i.test((n as { page: string }).page))
        .slice(0, 10)
        .map((n) => ({ label: String(n.label).slice(0, 40), page: n.page }))
    : [];

  return {
    id: opts.dir,
    name: String(manifest.name ?? opts.name).slice(0, 60),
    version: String(manifest.version ?? "1.0.0").slice(0, 20),
    description: String(manifest.description ?? opts.description ?? "").slice(0, 300),
    permissions: Array.isArray(manifest.permissions)
      ? manifest.permissions.map(normPerm).filter((p): p is string => p !== null).slice(0, 10)
      : [],
    ...(nav.length ? { ui: { nav } } : {}),
  };
}

// Store a user plugin submission for admin review. Nothing runs until approved.
export function submitPlugin(opts: {
  name: string;
  description: string;
  manifest: Record<string, unknown>;
  code: string;
  authorId: string;
}): { id: string } {
  if (!opts.name?.trim()) throw new Error("name is required");
  if (!opts.code?.trim()) throw new Error("index.js code is required");
  if (opts.code.length > MAX_CODE_BYTES) throw new Error("code exceeds 200KB limit");

  const base = slugify(opts.name || String(opts.manifest?.name ?? "plugin"));
  let id = base;
  for (let i = 2; existsSync(path.join(SUBMISSIONS_DIR, id)); i++) id = `${base}-${i}`;

  const dir = path.join(SUBMISSIONS_DIR, id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "plugin.json"), JSON.stringify(buildCleanManifest({ ...opts, dir: id }), null, 2));
  writeFileSync(path.join(dir, "index.js"), opts.code);
  writeFileSync(
    path.join(dir, "meta.json"),
    JSON.stringify({ authorId: opts.authorId, createdAt: new Date().toISOString() } satisfies SubmissionMeta),
  );
  return { id };
}

// Admin approves a submission → installs it into plugins/ enabled.
export function approveSubmission(submissionId: string): { dir: string } {
  if (!/^[a-z0-9-]+$/i.test(submissionId)) throw new Error("invalid submission id");
  const src = path.join(SUBMISSIONS_DIR, submissionId);
  if (!existsSync(src)) throw new Error("submission not found");
  const meta = JSON.parse(readFileSync(path.join(src, "meta.json"), "utf8")) as SubmissionMeta;

  const base = slugify(submissionId);
  let dir = base;
  for (let i = 2; existsSync(path.join(PLUGINS_DIR, dir)); i++) dir = `${base}-${i}`;

  const dest = path.join(PLUGINS_DIR, dir);
  mkdirSync(dest, { recursive: true });
  // Re-sanitize manifest id to match the final dir name.
  const manifest = JSON.parse(readFileSync(path.join(src, "plugin.json"), "utf8")) as Record<string, unknown>;
  manifest.id = dir;
  writeFileSync(path.join(dest, "plugin.json"), JSON.stringify(manifest, null, 2));
  writeFileSync(path.join(dest, "index.js"), readFileSync(path.join(src, "index.js"), "utf8"));

  const state = readState();
  state[dir] = true;
  writeState(state);

  const uploads = readUploads();
  uploads[dir] = { authorId: meta.authorId, approved: true };
  writeUploads(uploads);

  // Remove the submission so it no longer shows as pending.
  rmSync(src, { recursive: true, force: true });

  return { dir };
}

export function rejectSubmission(submissionId: string) {
  if (!/^[a-z0-9-]+$/i.test(submissionId)) throw new Error("invalid submission id");
  const src = path.join(SUBMISSIONS_DIR, submissionId);
  if (existsSync(src)) rmSync(src, { recursive: true, force: true });
}

// Install a user-uploaded plugin directly (legacy path — kept for compat).
export function installPluginUpload(opts: {
  name: string;
  description: string;
  manifest: Record<string, unknown>;
  code: string;
  authorId: string;
}): { dir: string } {
  if (!opts.name?.trim()) throw new Error("name is required");
  if (!opts.code?.trim()) throw new Error("index.js code is required");
  if (opts.code.length > MAX_CODE_BYTES) throw new Error("code exceeds 200KB limit");

  const base = slugify(opts.name || String(opts.manifest?.name ?? "plugin"));
  let dir = base;
  for (let i = 2; existsSync(path.join(PLUGINS_DIR, dir)); i++) dir = `${base}-${i}`;

  mkdirSync(path.join(PLUGINS_DIR, dir), { recursive: true });
  writeFileSync(path.join(PLUGINS_DIR, dir, "plugin.json"), JSON.stringify(buildCleanManifest({ ...opts, dir }), null, 2));
  writeFileSync(path.join(PLUGINS_DIR, dir, "index.js"), opts.code);

  const state = readState();
  state[dir] = true;
  writeState(state);

  const uploads = readUploads();
  uploads[dir] = { authorId: opts.authorId, approved: false };
  writeUploads(uploads);

  return { dir };
}

interface PluginModule {
  init?: (ctx: Record<string, unknown>) => void | Promise<void>;
  renderPage?: (ctx: Record<string, unknown>, slug: string) => unknown;
  pages?: Record<string, (ctx: Record<string, unknown>) => unknown>;
  [key: string]: unknown;
}

function loadPluginModule(plugin: PluginInfo): PluginModule {
  const indexPath = path.join(PLUGINS_DIR, plugin.dir, "index.js");
  const code = readFileSync(indexPath, "utf8");
  const sandbox: Record<string, unknown> = {
    module: { exports: {} },
    exports: {},
    console: { log: () => {}, warn: () => {}, error: () => {} },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Buffer,
    process: { env: {} },
    require: (id: string) => {
      const mod = PLUGIN_REQUIRE[id] ?? PLUGIN_REQUIRE[id.replace(/^node:/, "")];
      if (mod === undefined) throw new Error(`plugin require("${id}") is not allowed`);
      return mod;
    },
    __dirname: path.join(PLUGINS_DIR, plugin.dir),
  };
  const modRef = sandbox.module as { exports: PluginModule };
  sandbox.exports = modRef.exports;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { timeout: 5000, filename: `${plugin.id}/index.js` });
  return (sandbox.module as { exports: PluginModule }).exports as PluginModule;
}

export interface PluginPageResult {
  title?: string;
  html: string;
}

// Render a plugin-contributed page. Plugins return { title?, html } — html is
// injected into the panel layout. Only enabled plugins with panel.read/write
// or no data needs should be trusted; admins install plugins deliberately.
export async function renderPluginPage(dir: string, slug: string): Promise<PluginPageResult | null> {
  const plugin = listPlugins().find((p) => p.dir === dir && p.enabled);
  if (!plugin) return null;
  const indexPath = path.join(PLUGINS_DIR, plugin.dir, "index.js");
  if (!existsSync(indexPath)) return null;

  const mod = loadPluginModule(plugin);
  const ctx = buildContext(plugin);
  let result: unknown;
  if (mod.pages && typeof mod.pages[slug] === "function") {
    result = await mod.pages[slug](ctx);
  } else if (typeof mod.renderPage === "function") {
    result = await mod.renderPage(ctx, slug);
  } else {
    return null;
  }
  if (!result || typeof result !== "object") return { title: plugin.name, html: String(result ?? "") };
  const r = result as { title?: unknown; html?: unknown; body?: unknown };
  return {
    title: typeof r.title === "string" ? r.title : plugin.name,
    html: String(r.html ?? r.body ?? ""),
  };
}

// Nav items contributed by enabled plugins → sidebar.
export function pluginNavItems(): { label: string; href: string; plugin: string }[] {
  return listPlugins()
    .filter((p) => p.enabled)
    .flatMap((p) => p.nav.map((n) => ({ label: n.label, href: `/p/${p.dir}/${n.page}`, plugin: p.name })));
}

// Whitelisted builtins plugins may require — no fs/net/child_process.
const PLUGIN_REQUIRE: Record<string, unknown> = {
  crypto,
  "node:crypto": crypto,
  util,
  "node:util": util,
  path: path,
  "node:path": path,
};

function buildContext(plugin: PluginInfo): Record<string, unknown> {
  const perms = new Set(plugin.permissions);
  const logs: string[] = [];
  const ctx: Record<string, unknown> = {
    log: (msg: unknown) => logs.push(String(msg)),
    config: {},
  };
  if (perms.has("panel.read") || perms.has("panel.write")) {
    ctx.panel = {
      prisma,
      canWrite: perms.has("panel.write"),
    };
  }
  if (perms.has("notify")) {
    ctx.notify = async (userId: string, title: string, body: string, type = "plugin") => {
      await prisma.notification.create({ data: { userId, title, body, type } });
    };
  }
  if (perms.has("http")) {
    ctx.http = {
      get: (url: string, opts?: RequestInit) => fetch(url, { ...opts, method: "GET" }),
      post: (url: string, body?: unknown, opts?: RequestInit) =>
        fetch(url, {
          ...opts,
          method: "POST",
          headers: { "Content-Type": "application/json", ...(opts?.headers as Record<string, string> | undefined) },
          body: typeof body === "string" ? body : JSON.stringify(body ?? {}),
        }),
      fetch,
    };
  }
  return ctx;
}

export async function initPlugins(): Promise<{ loaded: string[]; errors: { id: string; error: string }[] }> {
  const loaded: string[] = [];
  const errors: { id: string; error: string }[] = [];
  for (const plugin of listPlugins()) {
    if (!plugin.enabled) continue;
    const indexPath = path.join(PLUGINS_DIR, plugin.dir, "index.js");
    if (!existsSync(indexPath)) {
      errors.push({ id: plugin.id, error: "missing index.js" });
      continue;
    }
    try {
      const mod = loadPluginModule(plugin);
      const ctx = buildContext(plugin);
      if (typeof mod.init === "function") await mod.init(ctx);
      loaded.push(plugin.id);
    } catch (e) {
      errors.push({ id: plugin.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return { loaded, errors };
}
