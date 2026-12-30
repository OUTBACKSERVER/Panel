export const instant = false;

import { ExternalServerList } from "@/components/external-server-list";

export default function VpsPage() {
  return (
    <ExternalServerList
      kind="VPS"
      title="My VPS"
      description="Your virtual private servers — start, stop and restart them here."
      emptyHint="No VPS servers yet — order a VPS plan on the website and our team will set it up."
    />
  );
}
