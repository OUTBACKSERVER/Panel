import { Card } from "@/components/ui";

const PLUGIN_CSS = `
  .plugin-page h1,.plugin-page h2,.plugin-page h3{font-weight:600;margin:1rem 0 .5rem}
  .plugin-page h1{font-size:1.25rem}.plugin-page h2{font-size:1.1rem}
  .plugin-page p{margin:.5rem 0;font-size:.875rem;color:var(--muted-foreground)}
  .plugin-page table{width:100%;border-collapse:collapse;font-size:.875rem;margin:.75rem 0}
  .plugin-page th,.plugin-page td{border:1px solid var(--border);padding:.5rem .75rem;text-align:left}
  .plugin-page th{background:var(--muted);font-weight:500}
  .plugin-page ul,.plugin-page ol{margin:.5rem 0 .5rem 1.25rem;font-size:.875rem}
  .plugin-page li{margin:.25rem 0}
  .plugin-page a{color:var(--brand);text-decoration:underline}
  .plugin-page code{background:var(--muted);padding:.1rem .35rem;border-radius:4px;font-size:.8em}
  .plugin-page .grid{display:grid;gap:.75rem}
  .plugin-page .card{border:1px solid var(--border);border-radius:var(--radius);padding:.75rem}
`;

export function PluginHtml({ html }: { html: string }) {
  return (
    <Card className="plugin-page">
      <div dangerouslySetInnerHTML={{ __html: html }} />
      <style>{PLUGIN_CSS}</style>
    </Card>
  );
}
