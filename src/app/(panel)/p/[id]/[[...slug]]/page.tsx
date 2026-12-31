export const instant = false;

import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { renderPluginPage } from "@/lib/plugins";
import { PageHeader } from "@/components/ui";
import { PluginHtml } from "@/components/plugin-html";

export default async function PluginPage({ params }: { params: Promise<{ id: string; slug?: string[] }> }) {
  await requireUser();
  const { id, slug } = await params;
  const pageSlug = slug?.join("/") || "index";

  let result;
  try {
    result = await renderPluginPage(id, pageSlug);
  } catch (e) {
    result = { title: "Plugin error", html: `<p class="text-sm text-red-500">${e instanceof Error ? e.message.replace(/</g, "&lt;") : "Plugin failed"}</p>` };
  }
  if (!result) notFound();

  return (
    <div>
      <PageHeader title={result.title ?? "Plugin"} description={`Provided by plugin "${id}"`} />
      <PluginHtml html={result.html} />
    </div>
  );
}
