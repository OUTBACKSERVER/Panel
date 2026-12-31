# OutbackServers — Panel (`panel.outbackservers.xyz`)

Customer + admin control panel. Next.js 16 (App Router, Turbopack), TypeScript,
Tailwind CSS v4, Prisma 7 → PostgreSQL (Aiven), argon2id password hashing,
DB-backed sessions.

## Setup

```bash
npm install
cp .env.example .env   # fill in DATABASE_URL etc.
npm run db:push        # sync schema to Postgres
npm run db:seed        # admin user, services, templates, products
npm run dev
```

Seeded admin (first run): `admin@outbackservers.local` with a generated password
printed to the console, or set `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`.

## Database TLS

Aiven requires TLS. Either set `DATABASE_CA_CERT_PATH` to the project CA cert
(recommended) or `PGSSL_INSECURE=true` for local development only.

## Structure

- `src/lib/` — prisma client, auth (sessions, argon2id, audit), server actions
- `src/app/(auth)/` — login / register
- `src/app/(panel)/` — customer + admin UI (server components + server actions)
- `src/app/api/` — REST endpoints (`/api/status`, server metrics/console proxy)
- `src/proxy.ts` — edge route guard (session cookie presence; real validation server-side)
- `prisma/` — schema + seed

## Plugins

`plugins/<name>/` contains installable plugins (`plugin.json` + `index.js`).
Plugins run in a sandboxed `vm` context with whitelisted requires and declared
permissions (`panel.read|write`, `notify`, `http`, `files`).

- Admin UI: `/admin/plugins` — install (zip upload or marketplace), enable/disable,
  configure, uninstall. Per-plugin config is schema-driven via `config` fields in
  `plugin.json` (text, textarea, number, boolean, select, games picker) and stored
  in `plugins/.config.json`; plugins read it as `ctx.config`.
- `ui.serverTabs` in the manifest injects tabs into the server manager, filtered
  by `games` (game slugs) and `loaders` (e.g. `paper`, `fabric`, `forge`).
- Plugins can export functions (e.g. `search`, `resolve`) reachable via
  `GET/POST /api/plugins/<dir>?server=<id>` for interactive UIs.
- Bundled plugins: `outback-mods` (Modrinth + CurseForge mod/modpack browser,
  installs into `mods/`) and `outback-plugins` (Hangar + Modrinth Paper plugin
  browser, installs into `plugins/`).

## Server software switching

The server Settings tab lets owners change Minecraft Java software
(Vanilla/Paper/Purpur/Spigot/Fabric/Forge/NeoForge/Quilt) and version. The panel
calls the node agent's `/v1/servers/:uuid/env` endpoint, which merges the new
`TYPE`/`VERSION` env into the stored spec and recreates the container **keeping
the world and files** — unlike `/reinstall`, which wipes the server directory.

## Notes

- Server power actions call the node agent at `{scheme}://{node.fqdn}/v1/servers/{uuid}/{action}`
  with the node's bearer secret. Until a node agent is deployed, actions report
  "node unreachable" honestly rather than faking state.
- Console logs are proxied through `/api/servers/[id]/console` so node secrets
  never reach the browser.
- `/api/status` is public JSON for the independent status page host.
