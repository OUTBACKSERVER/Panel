export const instant = false;

import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSettings, SETTING_KEYS } from "@/lib/settings";
import { Card, PageHeader } from "@/components/ui";
import { ServiceStatusControls } from "@/components/admin-settings-controls";
import { UpdateCard } from "@/components/update-card";
import { NodeUpdatesCard } from "@/components/node-updates-card";
import { PanelSettingsForm, SmtpSettingsForm } from "@/components/settings-forms";
import type { HealthStatus } from "@/generated/prisma/client";
import { Palette, Mail, Activity, BarChart3 } from "lucide-react";


const SERVICES = [
  { key: "website", label: "Website (outbackservers.xyz)" },
  { key: "panel", label: "Panel (panel.outbackservers.xyz)" },
  { key: "discord-bot", label: "Discord Bot" },
];

export default async function AdminSettingsPage() {
  const user = await requireRole("ADMIN");
  void user;

  const [existing, settings, userCount, serverCount, auditCount, nodes] = await Promise.all([
    prisma.serviceStatus.findMany(),
    getSettings(),
    prisma.user.count(),
    prisma.server.count(),
    prisma.auditLog.count(),
    prisma.node.findMany({
      select: { id: true, name: true, fqdn: true, location: true, agentVersion: true, status: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const byKey = new Map(existing.map((s) => [s.key, s]));

  const rows = SERVICES.map((s) => ({
    ...s,
    status: (byKey.get(s.key)?.status ?? "OPERATIONAL") as HealthStatus,
    message: byKey.get(s.key)?.message ?? "",
  }));

  const smtpPassSet = Boolean(settings[SETTING_KEYS.smtpPass]);

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Branding, email, service status and platform configuration" />

      <Card>
        <div className="mb-4 flex items-center gap-2">
          <Palette className="h-4 w-4 text-muted" />
          <h2 className="font-semibold">Branding</h2>
        </div>
        <PanelSettingsForm
          defaults={{
            name: settings[SETTING_KEYS.panelName] || "OutbackServers",
            tagline: settings[SETTING_KEYS.panelTagline] || "",
          }}
        />
      </Card>

      <Card>
        <div className="mb-4 flex items-center gap-2">
          <Mail className="h-4 w-4 text-muted" />
          <h2 className="font-semibold">Email (SMTP)</h2>
        </div>
        <SmtpSettingsForm
          defaults={{
            enabled: settings[SETTING_KEYS.smtpEnabled] === "true",
            host: settings[SETTING_KEYS.smtpHost] || "",
            port: settings[SETTING_KEYS.smtpPort] || "587",
            user: settings[SETTING_KEYS.smtpUser] || "",
            pass: "", // write-only — blank keeps the stored password
            from: settings[SETTING_KEYS.smtpFrom] || "",
          }}
        />
        {smtpPassSet && (
          <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">A password is stored — leave the field blank to keep it.</p>
        )}
      </Card>

      <Card>
        <div className="mb-1 flex items-center gap-2">
          <Activity className="h-4 w-4 text-muted" />
          <h2 className="font-semibold">Service status</h2>
        </div>
        <p className="mb-4 text-sm text-muted">
          Manually override what the public status page reports. Independent monitoring workers will reconcile this automatically.
        </p>
        <ServiceStatusControls services={rows} />
      </Card>

      <UpdateCard />

      <NodeUpdatesCard nodes={nodes} />

      <Card>
        <div className="mb-4 flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-muted" />
          <h2 className="font-semibold">Platform</h2>
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div><dt className="text-muted">Users</dt><dd className="font-medium">{userCount}</dd></div>
          <div><dt className="text-muted">Servers</dt><dd className="font-medium">{serverCount}</dd></div>
          <div><dt className="text-muted">Audit entries</dt><dd className="font-medium">{auditCount}</dd></div>
        </dl>
        <p className="mt-4 text-xs text-muted">
          SMTP credentials above are stored in the database and take effect once an email sender is wired up.
          Other secrets (API keys, node secrets) live in environment variables — never in the database.
        </p>
      </Card>
    </div>
  );
}
