export const instant = false;

import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Card, PageHeader } from "@/components/ui";
import { PasswordForm, ThemeSelector, SessionList } from "@/components/profile-controls";
import { TwoFactorCard } from "@/components/twofactor-card";
import { formatDate } from "@/lib/utils";


export default async function ProfilePage() {
  const ctx = await getSession();
  if (!ctx) redirect("/login");
  const { user } = ctx;

  const [sessions, loginHistory] = await Promise.all([
    prisma.session.findMany({
      where: { userId: user.id, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.loginHistory.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Profile" description="Manage your account, security and preferences" />

      <Card>
        <h2 className="mb-4 font-semibold">Account</h2>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-muted">Username</dt><dd className="font-medium">{user.username}</dd></div>
          <div><dt className="text-muted">Email</dt><dd className="font-medium">{user.email}</dd></div>
          <div><dt className="text-muted">Role</dt><dd className="font-medium capitalize">{user.role.toLowerCase()}</dd></div>
          <div><dt className="text-muted">Member since</dt><dd className="font-medium">{formatDate(user.createdAt)}</dd></div>
        </dl>
      </Card>

      <Card>
        <h2 className="mb-1 font-semibold">Theme</h2>
        <p className="mb-4 text-sm text-muted">Saved to your account and applied across the panel.</p>
        <ThemeSelector current={user.theme} />
      </Card>

      <Card>
        <h2 className="mb-1 font-semibold">Two-factor authentication</h2>
        <p className="mb-4 text-sm text-muted">Protect your account with an authenticator app and backup recovery codes.</p>
        <TwoFactorCard enabled={user.twoFactorEnabled} />
      </Card>

      <Card>
        <h2 className="mb-4 font-semibold">Change password</h2>
        <PasswordForm />
      </Card>

      <SessionList sessions={sessions.map((s) => ({
        id: s.id,
        ip: s.ip,
        userAgent: s.userAgent,
        createdAt: s.createdAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        current: s.id === ctx.session.id,
      }))} />

      <Card>
        <h2 className="mb-4 font-semibold">Recent login activity</h2>
        {loginHistory.length === 0 ? (
          <p className="text-sm text-muted">No logins recorded.</p>
        ) : (
          <ul className="divide-y divide-border text-sm">
            {loginHistory.map((l) => (
              <li key={l.id} className="flex items-center justify-between py-2">
                <div>
                  <span className={l.success ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"}>
                    {l.success ? "Successful" : "Failed"}
                  </span>
                  {l.ip && <span className="ml-2 text-muted">{l.ip}</span>}
                  {l.userAgent && <span className="ml-2 hidden text-xs text-muted sm:inline">{l.userAgent.slice(0, 60)}</span>}
                </div>
                <span className="text-xs text-muted">{formatDate(l.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
