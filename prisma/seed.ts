import "dotenv/config";
import argon2 from "argon2";
import { readFileSync } from "fs";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const ssl = process.env.DATABASE_CA_CERT_PATH
  ? { ca: readFileSync(process.env.DATABASE_CA_CERT_PATH, "utf8"), rejectUnauthorized: true }
  : process.env.PGSSL_INSECURE === "true"
    ? { rejectUnauthorized: false }
    : undefined;

const dbUrl = new URL(process.env.DATABASE_URL!);
dbUrl.searchParams.delete("sslmode");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: dbUrl.toString(), ssl }),
});

async function main() {
  // Admin account — override with SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD
  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? "admin@outbackservers.local";
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? "ChangeMe!" + Math.random().toString(36).slice(2, 10);

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      username: "admin",
      email: adminEmail,
      passwordHash: await argon2.hash(adminPassword, { type: argon2.argon2id }),
      role: "ADMIN",
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
      preferences: { create: {} },
    },
  });
  console.log(`Admin ready: ${admin.email} / ${adminPassword}`);

  // Public service statuses
  const services = [
    { key: "website", label: "Website" },
    { key: "panel", label: "Panel" },
    { key: "discord-bot", label: "Discord Bot" },
    { key: "database", label: "Database" },
  ];
  for (const s of services) {
    await prisma.serviceStatus.upsert({
      where: { key: s.key },
      update: {},
      create: { ...s, status: "OPERATIONAL" },
    });
  }

  // Starter templates (trusted, pinned images)
  const templates = [
    {
      name: "Minecraft — Paper",
      slug: "paper",
      category: "game",
      image: "itzg/minecraft-server:java25",
      startupCommand: "java -Xms128M -Xmx${MEMORY}M -jar paper.jar nogui",
      minMemoryMb: 1024,
      recommendedMemoryMb: 4096,
      minDiskMb: 5120,
      description: "High-performance Minecraft server (PaperMC).",
    },
    {
      name: "Minecraft — Vanilla",
      slug: "vanilla",
      category: "game",
      image: "itzg/minecraft-server:java25",
      startupCommand: "java -Xms128M -Xmx${MEMORY}M -jar minecraft_server.jar nogui",
      minMemoryMb: 1024,
      recommendedMemoryMb: 4096,
      minDiskMb: 5120,
      description: "Official Minecraft dedicated server.",
    },
    {
      name: "Discord Bot",
      slug: "discord-bot",
      category: "bot",
      image: "node:22-alpine",
      startupCommand: "node index.js",
      minMemoryMb: 256,
      recommendedMemoryMb: 512,
      minDiskMb: 1024,
      description: "Node.js Discord bot template.",
    },
    {
      name: "Static Website",
      slug: "static-site",
      category: "web",
      image: "nginx:alpine",
      startupCommand: "",
      minMemoryMb: 128,
      recommendedMemoryMb: 256,
      minDiskMb: 1024,
      description: "Nginx static file hosting.",
    },
    {
      name: "Terraria",
      slug: "terraria",
      category: "game",
      image: "ghcr.io/terraria-contrib/terraria:latest",
      startupCommand: "",
      ports: [{ container: 7777 }],
      minMemoryMb: 1024,
      recommendedMemoryMb: 2048,
      minDiskMb: 4096,
      description: "Terraria dedicated server (tShock-ready image).",
    },
    {
      name: "San Andreas MP",
      slug: "samp",
      category: "game",
      image: "cm2network/samp:latest",
      startupCommand: "",
      ports: [{ container: 7777 }],
      minMemoryMb: 512,
      recommendedMemoryMb: 1024,
      minDiskMb: 2048,
      description: "San Andreas Multiplayer dedicated server.",
    },
    {
      name: "Redis",
      slug: "redis",
      category: "app",
      image: "redis:7-alpine",
      startupCommand: "",
      ports: [{ container: 6379 }],
      minMemoryMb: 128,
      recommendedMemoryMb: 512,
      minDiskMb: 1024,
      description: "Redis in-memory data store.",
    },
    {
      name: "Gitea",
      slug: "gitea",
      category: "app",
      image: "gitea/gitea:1",
      startupCommand: "",
      ports: [{ container: 3000 }],
      minMemoryMb: 512,
      recommendedMemoryMb: 1024,
      minDiskMb: 5120,
      description: "Self-hosted Git service (SQLite default).",
    },
    {
      name: "Uptime Kuma",
      slug: "uptime-kuma",
      category: "app",
      image: "louislam/uptime-kuma:1",
      startupCommand: "",
      ports: [{ container: 3001 }],
      minMemoryMb: 256,
      recommendedMemoryMb: 512,
      minDiskMb: 2048,
      description: "Self-hosted uptime monitoring.",
    },
    {
      name: "PHP (Apache)",
      slug: "php",
      category: "web",
      image: "php:8.3-apache",
      startupCommand: "",
      ports: [{ container: 80 }],
      minMemoryMb: 256,
      recommendedMemoryMb: 512,
      minDiskMb: 2048,
      description: "PHP 8.3 on Apache — drop your site in /server.",
    },
    {
      name: "Python App",
      slug: "python-app",
      category: "app",
      image: "python:3.12-alpine",
      startupCommand: "python main.py",
      ports: [{ container: 8000 }],
      minMemoryMb: 256,
      recommendedMemoryMb: 512,
      minDiskMb: 1024,
      description: "Python 3.12 app — runs main.py.",
    },
    {
      name: "Node.js App",
      slug: "node-app",
      category: "app",
      image: "node:22-alpine",
      startupCommand: "node index.js",
      ports: [{ container: 3000 }],
      minMemoryMb: 256,
      recommendedMemoryMb: 512,
      minDiskMb: 1024,
      description: "Generic Node.js app — runs index.js.",
    },
    {
      name: "Java App",
      slug: "java-app",
      category: "app",
      image: "eclipse-temurin:21-jre",
      startupCommand: "java -jar app.jar",
      ports: [{ container: 8080 }],
      minMemoryMb: 512,
      recommendedMemoryMb: 2048,
      minDiskMb: 2048,
      description: "Java 21 app — runs app.jar.",
    },
    {
      name: "Jellyfin",
      slug: "jellyfin",
      category: "app",
      image: "jellyfin/jellyfin:latest",
      startupCommand: "",
      ports: [{ container: 8096 }, { container: 8920 }],
      minMemoryMb: 1024,
      recommendedMemoryMb: 2048,
      minDiskMb: 10240,
      description: "Self-hosted media server.",
    },
  ];
  for (const t of templates) {
    await prisma.serverTemplate.upsert({
      where: { slug: t.slug },
      update: {},
      create: t,
    });
  }

  // Starter products
  const products = [
    { name: "Starter", priceCents: 399, currency: "AUD", memoryMb: 1024, cpuPercent: 100, diskMb: 10240, maxServers: 1, description: "Entry hosting plan" },
    { name: "Standard", priceCents: 899, currency: "AUD", memoryMb: 4096, cpuPercent: 200, diskMb: 40960, maxServers: 3, description: "Everyday hosting" },
    { name: "Pro", priceCents: 1999, currency: "AUD", memoryMb: 16384, cpuPercent: 400, diskMb: 102400, maxServers: 10, description: "Heavy workloads" },
  ];
  for (const p of products) {
    const existing = await prisma.product.findFirst({ where: { name: p.name } });
    if (!existing) await prisma.product.create({ data: p });
  }

  // ---- Game ordering catalog ----
  const mcTemplate = await prisma.serverTemplate.findUnique({ where: { slug: "paper" } });
  const terrariaTemplate = await prisma.serverTemplate.findUnique({ where: { slug: "terraria" } });
  const allProducts = await prisma.product.findMany();

  const games = [
    { slug: "minecraft-java", name: "Minecraft Java Edition", description: "The original Minecraft — Java Edition servers with Paper, Purpur, Forge and more.", featured: true, sortOrder: 0, templateId: mcTemplate?.id },
    { slug: "minecraft-bedrock", name: "Minecraft Bedrock Edition", description: "Minecraft for consoles, mobile and Windows — Bedrock dedicated server.", featured: true, sortOrder: 1, templateId: mcTemplate?.id },
    { slug: "terraria", name: "Terraria", description: "Build, fight and explore in this beloved 2D sandbox adventure.", featured: true, sortOrder: 2, templateId: terrariaTemplate?.id },
    { slug: "satisfactory", name: "Satisfactory", description: "Factory building and automation on an alien planet.", sortOrder: 3 },
    { slug: "rust", name: "Rust", description: "Brutal multiplayer survival — build, raid and dominate.", sortOrder: 4 },
    { slug: "project-zomboid", name: "Project Zomboid", description: "The definitive zombie survival sandbox.", sortOrder: 5 },
    { slug: "palworld", name: "Palworld", description: "Catch, farm and battle with mysterious creatures.", sortOrder: 6 },
    { slug: "valheim", name: "Valheim", description: "Conquer Viking purgatory with friends.", sortOrder: 7 },
    { slug: "farming-simulator-25", name: "Farming Simulator 25", description: "Run your own farm and machinery empire.", sortOrder: 8 },
    { slug: "ark", name: "ARK: Survival Evolved", description: "Survive, taming and building on a dangerous island.", sortOrder: 9 },
  ];

  for (const g of games) {
    const game = await prisma.game.upsert({
      where: { slug: g.slug },
      update: { name: g.name, description: g.description, featured: g.featured, sortOrder: g.sortOrder, templateId: g.templateId ?? null },
      create: g,
    });
    // Link every product as an orderable plan (admins can change per-game later).
    for (const [i, p] of allProducts.entries()) {
      await prisma.gamePlan.upsert({
        where: { gameId_productId: { gameId: game.id, productId: p.id } },
        update: {},
        create: { gameId: game.id, productId: p.id, sortOrder: i, popular: p.name === "Standard" },
      });
    }
  }

  // Minecraft Java — dynamic config steps
  const mcJava = await prisma.game.findUnique({ where: { slug: "minecraft-java" } });
  if (mcJava) {
    const javaVersions = ["1.21.4", "1.21.1", "1.20.6"];
    const bedrockVersions = ["1.21.50", "1.21.40"];
    for (const [i, v] of javaVersions.entries()) {
      await prisma.gameVersion.upsert({
        where: { id: `seed-mcjava-${v}` },
        update: {},
        create: { id: `seed-mcjava-${v}`, gameId: mcJava.id, label: v, edition: "java", sortOrder: i },
      });
    }
    const mcSteps = [
      {
        key: "name", title: "Server name", type: "text", required: true, sortOrder: 0,
        helpText: "What would you like to name your server?",
        validation: { minLength: 3, maxLength: 32, pattern: "^[A-Za-z0-9 _-]+$", patternMessage: "Letters, numbers, spaces, dashes and underscores only." },
      },
      {
        key: "edition", title: "Minecraft edition", type: "select", required: true, sortOrder: 1,
        helpText: "Which Minecraft edition would you like?",
        options: [
          { value: "java", label: "Java Edition", description: "PC/Mac/Linux — the original version with mods." },
          { value: "bedrock", label: "Bedrock Edition", description: "Consoles, mobile and Windows 10/11." },
        ],
      },
      { key: "version", title: "Minecraft version", type: "version", required: true, sortOrder: 2, helpText: "Which Minecraft version would you like?" },
      {
        key: "software", title: "Server software", type: "select", required: true, sortOrder: 3,
        helpText: "Pick the server software for your edition.",
        options: [
          { value: "VANILLA", label: "Vanilla", description: "Official Mojang server.", when: { stepKey: "edition", equals: "java" } },
          { value: "PAPER", label: "Paper", description: "High-performance with plugin API.", when: { stepKey: "edition", equals: "java" } },
          { value: "PURPUR", label: "Purpur", description: "Paper fork with extra gameplay options.", when: { stepKey: "edition", equals: "java" } },
          { value: "SPIGOT", label: "Spigot", description: "Plugin-supporting CraftBukkit fork.", when: { stepKey: "edition", equals: "java" } },
          { value: "FORGE", label: "Forge", description: "Mod loader for Java.", when: { stepKey: "edition", equals: "java" } },
          { value: "FABRIC", label: "Fabric", description: "Lightweight mod loader for Java.", when: { stepKey: "edition", equals: "java" } },
          { value: "NEOFORGE", label: "NeoForge", description: "Community Forge successor.", when: { stepKey: "edition", equals: "java" } },
          { value: "VANILLA", label: "Vanilla (Bedrock)", description: "Official Bedrock dedicated server.", when: { stepKey: "edition", equals: "bedrock" } },
        ],
      },
    ];
    for (const s of mcSteps) {
      const existing = await prisma.gameConfigStep.findFirst({ where: { gameId: mcJava.id, key: s.key } });
      if (!existing) await prisma.gameConfigStep.create({ data: { ...s, gameId: mcJava.id, options: s.options ?? [], validation: s.validation ?? {} } });
    }
    for (const [i, v] of bedrockVersions.entries()) {
      await prisma.gameVersion.upsert({
        where: { id: `seed-mcbedrock-${v}` },
        update: {},
        create: { id: `seed-mcbedrock-${v}`, gameId: mcJava.id, label: v, edition: "bedrock", sortOrder: 10 + i },
      });
    }
  }

  // Minecraft Bedrock shares the catalog but gets bedrock-flavoured defaults
  const mcBedrock = await prisma.game.findUnique({ where: { slug: "minecraft-bedrock" } });
  if (mcBedrock) {
    const steps = [
      { key: "name", title: "Server name", type: "text", required: true, sortOrder: 0, helpText: "What would you like to name your server?", validation: { minLength: 3, maxLength: 32, pattern: "^[A-Za-z0-9 _-]+$", patternMessage: "Letters, numbers, spaces, dashes and underscores only." } },
      { key: "edition", title: "Minecraft edition", type: "select", required: true, sortOrder: 1, helpText: "Which Minecraft edition would you like?", options: [{ value: "bedrock", label: "Bedrock Edition", description: "Consoles, mobile and Windows 10/11." }] },
      { key: "version", title: "Minecraft version", type: "version", required: true, sortOrder: 2, helpText: "Which Minecraft version would you like?" },
      { key: "software", title: "Server software", type: "select", required: true, sortOrder: 3, helpText: "Pick the server software.", options: [{ value: "VANILLA", label: "Vanilla (Bedrock)", description: "Official Bedrock dedicated server." }] },
    ];
    for (const s of steps) {
      const existing = await prisma.gameConfigStep.findFirst({ where: { gameId: mcBedrock.id, key: s.key } });
      if (!existing) await prisma.gameConfigStep.create({ data: { ...s, gameId: mcBedrock.id, options: s.options ?? [], validation: s.validation ?? {} } });
    }
    for (const [i, v] of ["1.21.50", "1.21.40"].entries()) {
      await prisma.gameVersion.upsert({
        where: { id: `seed-mcbedrockg-${v}` },
        update: {},
        create: { id: `seed-mcbedrockg-${v}`, gameId: mcBedrock.id, label: v, edition: "bedrock", sortOrder: i },
      });
    }
  }

  console.log("Seed complete.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
