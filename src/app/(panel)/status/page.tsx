export const instant = false;

import { requireUser } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { StatusBoard } from "@/components/status-board";
import { getStatusPayload } from "@/lib/status-data";

export default async function StatusPage() {
  await requireUser();
  const payload = await getStatusPayload();

  return (
    <div>
      <PageHeader title="System status" description="Live operational status of OutbackServers services and nodes" />
      <StatusBoard initial={payload} />
    </div>
  );
}
