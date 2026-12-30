export {};
import { prisma } from "../src/lib/prisma";

async function main() {
  const admin = await prisma.user.findFirst({ where: { role: "ADMIN" }, select: { id: true, username: true, email: true } });
  if (!admin) throw new Error("no admin user");
  console.log("admin:", admin.username, admin.email);

  let node = await prisma.externalNode.findFirst({ where: { name: "Test VPS Node" } });
  if (!node) {
    node = await prisma.externalNode.create({
      data: { name: "Test VPS Node", kind: "VPS", host: "127.0.0.1", port: 8090, token: "test-token-12345", status: "online", lastSeenAt: new Date() },
    });
  }
  console.log("node:", node.id);

  let srv = await prisma.externalServer.findFirst({ where: { name: "Test VPS Server" } });
  if (!srv) {
    srv = await prisma.externalServer.create({
      data: { userId: admin.id, externalNodeId: node.id, name: "Test VPS Server", status: "stopped" },
    });
  }
  console.log("server uuid:", srv.uuid);

  const r = await fetch("http://127.0.0.1:8090/v1/servers", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer test-token-12345" },
    body: JSON.stringify({ id: srv.uuid, name: srv.name }),
  });
  console.log("agent register:", r.status, await r.text());
  await prisma.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
