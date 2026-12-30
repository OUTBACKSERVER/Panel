export const instant = false;

import { ExternalNodesManager } from "@/components/external-nodes-manager";

export default function VpsNodesPage() {
  return (
    <ExternalNodesManager
      kind="VPS"
      title="VPS nodes"
      description="External nodes that host customer VPS instances. Agents are installed separately from the Docker game nodes — register host, port and token here."
    />
  );
}
