import { Sidebar } from "@/components/sidebar";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ThemeSync } from "@/components/theme-sync";
import { pluginNavItems } from "@/lib/plugins";
import { getPanelName } from "@/lib/settings";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const isAdmin = user.role === "ADMIN" || user.role === "SUPPORT";

  const [unread, panelName] = await Promise.all([
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    getPanelName(),
  ]);

  return (
    <div className="min-h-screen">
      <ThemeSync theme={user.theme} />
      <Sidebar isAdmin={isAdmin} username={user.username} pluginNav={pluginNavItems()} panelName={panelName} />
      <main className="md:pl-60">
        <div className="mx-auto max-w-6xl px-4 py-6 pt-16 md:pt-6">{children}</div>
      </main>
      {unread > 0 && (
        <div className="fixed bottom-4 right-4 z-50 rounded-lg border border-accent/30 bg-card px-4 py-2 text-sm shadow-lg">
          <span className="font-medium text-accent">{unread}</span> unread notification{unread === 1 ? "" : "s"}
        </div>
      )}
    </div>
  );
}
