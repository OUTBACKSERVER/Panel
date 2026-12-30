export const instant = false;

import { ExternalNodesManager } from "@/components/external-nodes-manager";

export default function DedicatedNodesPage() {
  return (
    <ExternalNodesManager
      kind="DEDICATED"
      title="Dedicated Servers nodes"
      description="External nodes that host customer dedicated servers. Agents are installed separately from the Docker game nodes — register host, port and token here."
    />
  );
}
