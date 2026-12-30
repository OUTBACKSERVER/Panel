export const instant = false;

import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/ui";
import { CreateServerForm } from "@/components/create-server-form";


export default async function NewServerPage() {
  const user = await requireRole("ADMIN", "SUPPORT");
  const isStaff = true;

  const [nodes, templates, customers] = await Promise.all([
    prisma.node.findMany({ where: { status: "OPERATIONAL", maintenance: false } }),
    prisma.serverTemplate.findMany({ orderBy: { name: "asc" } }),
    isStaff ? prisma.user.findMany({ where: { role: "USER", status: "ACTIVE" }, select: { id: true, username: true, email: true }, orderBy: { username: "asc" } }) : Promise.resolve([]),
  ]);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Create a server" description="Provision a new container on a hosting node" />
      <CreateServerForm
        nodes={nodes.map((n) => ({ id: n.id, name: n.name, location: n.location }))}
        templates={templates.map((t) => ({
          id: t.id,
          name: t.name,
          description: t.description,
          minMemoryMb: t.minMemoryMb,
          recommendedMemoryMb: t.recommendedMemoryMb,
          minDiskMb: t.minDiskMb,
          image: t.image,
        }))}
        customers={customers}
        isStaff={isStaff}
      />
    </div>
  );
}
