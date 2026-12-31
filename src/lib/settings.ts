import { prisma } from "@/lib/prisma";

export const SETTING_KEYS = {
  panelName: "panel.name",
  panelTagline: "panel.tagline",
  smtpEnabled: "smtp.enabled",
  smtpHost: "smtp.host",
  smtpPort: "smtp.port",
  smtpUser: "smtp.user",
  smtpPass: "smtp.pass",
  smtpFrom: "smtp.from",
  serverCreation: "server.creationEnabled",
} as const;

export async function getSettings(keys?: string[]): Promise<Record<string, string>> {
  const rows = await prisma.setting.findMany({
    where: keys ? { key: { in: keys } } : undefined,
    select: { key: true, value: true },
  });
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export async function getPanelName(): Promise<string> {
  const s = await getSettings([SETTING_KEYS.panelName]);
  return s[SETTING_KEYS.panelName] || "OutbackServers";
}

export async function saveSettings(entries: Record<string, string>) {
  for (const [key, value] of Object.entries(entries)) {
    await prisma.setting.upsert({
      where: { key },
      create: { key, value },
      update: { value },
    });
  }
}
