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

## Notes

- Server power actions call the node agent at `{scheme}://{node.fqdn}/v1/servers/{uuid}/{action}`
  with the node's bearer secret. Until a node agent is deployed, actions report
  "node unreachable" honestly rather than faking state.
- Console logs are proxied through `/api/servers/[id]/console` so node secrets
  never reach the browser.
- `/api/status` is public JSON for the independent status page host.
