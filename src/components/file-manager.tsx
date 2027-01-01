"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Folder,
  FileText,
  File,
  ArrowUp,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  Download,
  X,
  Loader2,
} from "lucide-react";
import { Card, btnPrimary, btnSecondary } from "@/components/ui";

interface Entry {
  name: string;
  type: "dir" | "file";
  size: number;
  mtime: number;
}

interface FileData {
  content?: string;
  size?: number;
  error?: string;
  tooLarge?: boolean;
}

function joinPath(base: string, name: string) {
  return base ? `${base}/${name}` : name;
}
function parentPath(p: string) {
  const i = p.lastIndexOf("/");
  return i === -1 ? "" : p.slice(0, i);
}
function base64(buf: ArrayBuffer) {
  let s = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

export function FileManager({ serverId, worldUpload = false }: { serverId: string; worldUpload?: boolean }) {
  const [path, setPath] = useState("");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editor, setEditor] = useState<{ path: string; content: string; dirty: boolean; saving: boolean } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [worldUploading, setWorldUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const worldInput = useRef<HTMLInputElement>(null);

  const loadDir = useCallback(
    async (p: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/servers/${serverId}/files?path=${encodeURIComponent(p)}`);
        const data = await res.json();
        if (!res.ok) setError(data.error ?? "Failed to load directory");
        else {
          setEntries(data.entries ?? []);
          setPath(data.path ?? p);
        }
      } catch {
        setError("Node unreachable");
      } finally {
        setLoading(false);
      }
    },
    [serverId],
  );

  useEffect(() => {
    void Promise.resolve().then(() => loadDir(""));
  }, [loadDir]);

  const openFile = async (rel: string) => {
    setError(null);
    try {
      const res = await fetch(`/api/servers/${serverId}/files?file=${encodeURIComponent(rel)}`);
      const data: FileData = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to open file");
        return;
      }
      if (data.tooLarge) {
        setError(`File too large to edit in browser (${data.size} bytes)`);
        return;
      }
      setEditor({ path: rel, content: data.content ?? "", dirty: false, saving: false });
    } catch {
      setError("Node unreachable");
    }
  };

  const saveFile = async () => {
    if (!editor) return;
    setEditor({ ...editor, saving: true });
    try {
      const res = await fetch(`/api/servers/${serverId}/files`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: editor.path, content: editor.content }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok !== false) {
        setEditor({ ...editor, dirty: false, saving: false });
      } else {
        setError(data.error ?? "Save failed");
        setEditor({ ...editor, saving: false });
      }
    } catch {
      setError("Node unreachable");
      setEditor({ ...editor, saving: false });
    }
  };

  const deleteEntry = async (name: string, type: string) => {
    const rel = joinPath(path, name);
    if (!confirm(`Delete ${type === "dir" ? "folder" : "file"} "${rel}"? This cannot be undone.`)) return;
    const res = await fetch(`/api/servers/${serverId}/files?path=${encodeURIComponent(rel)}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) setError(data.error ?? "Delete failed");
    loadDir(path);
  };

  const downloadFile = async (name: string) => {
    const rel = joinPath(path, name);
    const res = await fetch(`/api/servers/${serverId}/files?file=${encodeURIComponent(rel)}`);
    const data = await res.json();
    if (!res.ok || typeof data.content !== "string") {
      setError(data.error ?? "Download failed (file may be binary or too large)");
      return;
    }
    const blob = new Blob([data.content], { type: "application/octet-stream" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const uploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setError(null);
    for (const f of Array.from(files)) {
      const dest = joinPath(path, f.name);
      try {
        const buf = await f.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
        const isText = !bytes.subarray(0, 8000).includes(0);
        const res = await fetch(`/api/servers/${serverId}/files`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            isText
              ? { path: dest, content: text }
              : { path: dest, content: base64(buf), encoding: "base64" },
          ),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.ok === false) setError(`Upload failed for ${f.name}: ${data.error ?? res.status}`);
      } catch {
        setError(`Upload failed for ${f.name}`);
      }
    }
    setUploading(false);
    if (fileInput.current) fileInput.current.value = "";
    loadDir(path);
  };

  const uploadWorld = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    if (!/\.zip$/i.test(f.name)) {
      setError("World upload must be a .zip file");
      return;
    }
    if (!confirm(`Upload "${f.name}" as the server world? This replaces the existing "world" folder — the server will restart if it's online.`)) return;
    setWorldUploading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/servers/${serverId}/world?dir=world`, {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: f,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        setError(data.error ?? "World upload failed");
      } else {
        setNotice(
          `World uploaded — ${data.files ?? "?"} files extracted.${data.restarted ? " Server restarted." : " Restart the server to load the new world."}`,
        );
        loadDir("world");
      }
    } catch {
      setError("Node unreachable");
    } finally {
      setWorldUploading(false);
      if (worldInput.current) worldInput.current.value = "";
    }
  };

  const sorted = [...entries].sort((a, b) =>
    a.type === b.type ? a.name.localeCompare(b.name) : a.type === "dir" ? -1 : 1,
  );

  return (
    <div className="space-y-4">
      <Card className="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          <button
            onClick={() => path && loadDir(parentPath(path))}
            disabled={!path}
            className="rounded-lg border border-border p-1.5 hover:bg-border/40 disabled:opacity-40"
            title="Parent directory"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
          <div className="flex-1 font-mono text-sm text-muted">
            /server{path ? `/${path}` : ""}
          </div>
          <button onClick={() => loadDir(path)} className="rounded-lg border border-border p-1.5 hover:bg-border/40" title="Refresh">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button onClick={() => fileInput.current?.click()} disabled={uploading} className={btnSecondary}>
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            Upload
          </button>
          {worldUpload && (
            <button onClick={() => worldInput.current?.click()} disabled={worldUploading} className={btnSecondary} title="Upload a world .zip — replaces the world folder">
              {worldUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              World .zip
            </button>
          )}
          <input
            ref={fileInput}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => uploadFiles(e.target.files)}
          />
          <input
            ref={worldInput}
            type="file"
            accept=".zip"
            className="hidden"
            onChange={(e) => uploadWorld(e.target.files)}
          />
        </div>

        {notice && (
          <div className="mx-4 mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-600 dark:text-emerald-400">
            {notice}
          </div>
        )}
        {error && (
          <div className="mx-4 mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        ) : sorted.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted">This directory is empty.</div>
        ) : (
          <ul className="divide-y divide-border">
            {sorted.map((e) => {
              const rel = joinPath(path, e.name);
              return (
                <li key={e.name} className="flex items-center gap-3 px-4 py-2.5 hover:bg-border/20">
                  {e.type === "dir" ? (
                    <Folder className="h-4 w-4 shrink-0 text-amber-500" />
                  ) : e.name.match(/\.(json|ya?ml|toml|ini|cfg|conf|txt|md|js|ts|py|sh|env|xml|html|css|log)$/i) ? (
                    <FileText className="h-4 w-4 shrink-0 text-accent" />
                  ) : (
                    <File className="h-4 w-4 shrink-0 text-muted" />
                  )}
                  <button
                    onClick={() => (e.type === "dir" ? loadDir(rel) : openFile(rel))}
                    className="flex-1 truncate text-left font-mono text-sm hover:text-accent"
                  >
                    {e.name}
                  </button>
                  <span className="hidden text-xs text-muted sm:inline">
                    {e.type === "dir" ? "folder" : `${(e.size / 1024).toFixed(1)} KiB`}
                  </span>
                  {e.type === "file" && (
                    <button onClick={() => downloadFile(e.name)} className="rounded p-1 text-muted hover:text-foreground" title="Download">
                      <Download className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    onClick={() => deleteEntry(e.name, e.type)}
                    className="rounded p-1 text-muted hover:text-red-500"
                    title="Delete"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {editor && (
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <div className="font-mono text-sm font-medium">{editor.path}</div>
            <button onClick={() => !editor.dirty || confirm("Discard unsaved changes?") ? setEditor(null) : null} className="text-muted hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>
          <textarea
            value={editor.content}
            onChange={(e) => setEditor({ ...editor, content: e.target.value, dirty: true })}
            spellCheck={false}
            className="h-96 w-full rounded-lg border border-border bg-black/60 p-3 font-mono text-xs text-emerald-300 outline-none focus:border-accent"
          />
          <div className="mt-3 flex items-center justify-between">
            <span className="text-xs text-muted">{editor.dirty ? "Unsaved changes" : "Saved"}</span>
            <button onClick={saveFile} disabled={!editor.dirty || editor.saving} className={btnPrimary}>
              {editor.saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save
            </button>
          </div>
        </Card>
      )}
    </div>
  );
}
