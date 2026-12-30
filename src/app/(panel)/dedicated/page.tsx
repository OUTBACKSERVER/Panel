export const instant = false;

import { ExternalServerList } from "@/components/external-server-list";

export default function DedicatedPage() {
  return (
    <ExternalServerList
      kind="DEDICATED"
      title="My Dedicated Servers"
      description="Your dedicated servers — start, stop and restart them here."
      emptyHint="No dedicated servers yet — order a dedicated plan on the website and it will appear here."
    />
  );
}
