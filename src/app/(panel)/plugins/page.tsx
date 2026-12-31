export const instant = false;

import { requireUser } from "@/lib/auth";
import { listSubmissions } from "@/lib/plugins";
import { PageHeader, Card, Badge } from "@/components/ui";
import { PluginUploadForm } from "@/components/plugin-upload-form";
import { Clock } from "lucide-react";

export default async function PluginsPage() {
  const user = await requireUser();
  const mySubmissions = listSubmissions().filter((s) => s.authorId === user.id);

  return (
    <div>
      <PageHeader
        title="Plugins"
        description="Upload a plugin zip — an admin reviews it before it goes live in the marketplace."
      />

      <Card className="mb-6">
        <PluginUploadForm />
      </Card>

      <h2 className="mb-3 text-sm font-medium text-muted">Your submissions</h2>
      {mySubmissions.length === 0 ? (
        <Card className="py-12 text-center">
          <p className="text-sm text-muted">You haven't submitted any plugins yet.</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {mySubmissions.map((s) => (
            <Card key={s.id} className="flex items-center gap-4">
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {s.name} <span className="text-xs text-muted">v{s.version}</span>
                </div>
                <p className="mt-0.5 text-sm text-muted">{s.description || "No description"}</p>
              </div>
              <Badge className="shrink-0 gap-1"><Clock className="h-3 w-3" />Pending review</Badge>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
