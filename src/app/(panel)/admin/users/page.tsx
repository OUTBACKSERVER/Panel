export const instant = false;

import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Card, PageHeader } from "@/components/ui";
import { AdminUserControls, CreateUserForm } from "@/components/admin-user-controls";
import { formatDate } from "@/lib/utils";
import type { UserRole, UserStatus } from "@/generated/prisma/client";


export default async function AdminUsersPage() {
  const user = await requireRole("ADMIN");
  void user;

  const users = await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { servers: true, sessions: true } } },
    take: 200,
  });

  return (
    <div>
      <PageHeader title="Users / Roles" description="Manage customer accounts, roles and sessions" />

      <Card className="mb-6">
        <h2 className="mb-4 font-semibold">Create account</h2>
        <CreateUserForm />
      </Card>

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted">
              <th className="px-5 py-3 font-medium">User</th>
              <th className="px-5 py-3 font-medium">Role</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium">Servers</th>
              <th className="px-5 py-3 font-medium">Joined</th>
              <th className="px-5 py-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-border last:border-0">
                <td className="px-5 py-3">
                  <div className="font-medium">{u.username}</div>
                  <div className="text-xs text-muted">{u.email}</div>
                </td>
                <td className="px-5 py-3 capitalize">{u.role.toLowerCase()}</td>
                <td className="px-5 py-3">
                  <span className={u.status === "ACTIVE" ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"}>
                    {u.status.toLowerCase().replace(/_/g, " ")}
                  </span>
                </td>
                <td className="px-5 py-3 text-muted">{u._count.servers}</td>
                <td className="px-5 py-3 text-muted">{formatDate(u.createdAt)}</td>
                <td className="px-5 py-3">
                  <AdminUserControls
                    userId={u.id}
                    role={u.role as UserRole}
                    status={u.status as UserStatus}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
