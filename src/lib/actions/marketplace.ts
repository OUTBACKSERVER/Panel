"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import AdmZip from "adm-zip";
import { requireUser, audit } from "@/lib/auth";
import { submitPlugin } from "@/lib/plugins";

const MAX_ZIP_BYTES = 2 * 1024 * 1024;

function extractPlugin(zipBuf: Buffer): { manifest: Record<string, unknown>; code: string } {
  const zip = new AdmZip(zipBuf);
  const entries = zip.getEntries().filter((e) => !e.isDirectory);

  const find = (suffix: string) =>
    entries.find((e) => e.entryName.replace(/\\/g, "/").toLowerCase().endsWith(`/${suffix}`) ||
      e.entryName.replace(/\\/g, "/").toLowerCase() === suffix);

  const manifestEntry = find("plugin.json");
  const codeEntry = find("index.js");
  if (!manifestEntry || !codeEntry) {
    throw new Error("Zip must contain plugin.json and index.js (at root or inside one folder)");
  }
  return {
    manifest: JSON.parse(manifestEntry.getData().toString("utf8")) as Record<string, unknown>,
    code: codeEntry.getData().toString("utf8"),
  };
}

export async function uploadPlugin(formData: FormData) {
  const user = await requireUser();
  const file = formData.get("file");
  const manifestRaw = String(formData.get("manifest") ?? "").trim();
  const code = String(formData.get("code") ?? "");
  const description = String(formData.get("description") ?? "").trim();

  let manifest: Record<string, unknown> = {};
  let pluginCode = code;
  let name = String(formData.get("name") ?? "").trim();

  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_ZIP_BYTES) return { ok: false, error: "Zip too large (max 2MB)" };
    if (!/\.zip$/i.test(file.name)) return { ok: false, error: "Upload a .zip file" };
    try {
      const extracted = extractPlugin(Buffer.from(await file.arrayBuffer()));
      manifest = extracted.manifest;
      pluginCode = extracted.code;
      name = name || String(manifest.name ?? "").trim();
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : "Could not read zip" };
    }
  } else if (manifestRaw || pluginCode) {
    if (manifestRaw.length > 20_000) return { ok: false, error: "Manifest too large" };
    if (manifestRaw) {
      try {
        manifest = JSON.parse(manifestRaw) as Record<string, unknown>;
      } catch {
        return { ok: false, error: "plugin.json is not valid JSON" };
      }
    }
  } else {
    return { ok: false, error: "Choose a .zip file or paste plugin.json + index.js" };
  }

  try {
    const { id } = submitPlugin({
      name: name || String(manifest.name ?? "plugin"),
      description: description || String(manifest.description ?? ""),
      manifest,
      code: pluginCode,
      authorId: user.id,
    });
    const h = await headers();
    await audit(user.id, "plugin.submit", "plugin", id, { name }, h.get("x-forwarded-for") ?? undefined);
    revalidatePath("/plugins");
    revalidatePath("/admin/plugins/marketplace");
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Upload failed" };
  }
}
