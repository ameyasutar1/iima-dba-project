# ShopSphere: e-commerce order management system

ShopSphere is a working online store with a back office, built from the *ShopSphere DDA project report*.
The report's database design (15 normalised tables, triggers, stored procedures, views and analytical SQL)
is the core of the system: PostgreSQL enforces the business rules, and the app is a thin layer over it.

| Layer | Technology |
| --- | --- |
| Storefront and back office | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, TanStack Query |
| API | FastAPI (Python 3.12), psycopg 3 async pool, Pydantic v2 |
| Database | PostgreSQL 17 on Supabase: private `shop` schema, PL/pgSQL triggers and procedures, RLS, materialized views |
| Queues | pgmq (Supabase Queues) as a transactional outbox, with retries, backoff and dead-letter queues |
| Cache | Redis / Upstash (CDN → Redis → materialized views → browser), with an in-memory fallback |
| Scheduling | Supabase pg_cron + pg_net (every minute); Vercel Cron as a daily fallback |
| Hosting | Vercel Services: `frontend/` (Next.js) and `backend/` (FastAPI at `/svc/api`) |

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the parts fit together.

## Features

**Storefront**:
- Category tree; full-text and typo-tolerant search (`wirless ear` finds *BassPods Wireless Earbuds*).
- Product pages with "frequently bought together" (market-basket self-join) and verified-buyer reviews.
- Cart with live stock checks.
- Checkout with coupons, 18% GST, and free shipping over ₹999. Checkout is idempotent: a double click never places two orders.
- Order tracking timeline; cancel before shipping, which restocks the items automatically.

**Back office** (`/admin`):
- KPI dashboard with charts.
- Order processing: the database enforces the order life-cycle state machine.
- Product CRUD, restock and stock adjustment, all through the inventory ledger.
- Inventory ledger with running balances, and a reorder list.
- Customer segments (Platinum / Gold / Regular).
- Coupons.
- The report's 12 analytical SQL queries, run live with their SQL shown.
- System page: queue depth, dead letters (with replay), notifications, cache stats, materialized views and the audit trail.

Roles: **admin** (full access) and **ops** (read-only for catalogue, coupons and system actions).

## Run it locally

Requires Docker, [uv](https://docs.astral.sh/uv/) and Node 22+.

```bash
make up          # Postgres 17 + pgmq on :54329, Redis on :63799
cp backend/.env.example backend/.env
make seed        # apply migrations + load the demo data
make api         # FastAPI on http://localhost:8000  (docs at /svc/api/docs)
make web         # Next.js on http://localhost:3000  (proxies /svc/api to :8000)
make worker      # optional: long-running queue worker (or press "Run workers now" in /admin/system)
```

Demo accounts (seed data):

| Where | Login | Password |
| --- | --- | --- |
| Storefront | `aarav.sharma@example.com` (any seeded customer) | `password123` |
| Back office | `admin` (full access) / `ops` (read-only) | `admin123` |

Checks: `make check` runs ruff, pytest, the TypeScript check and the Next.js build, which is what CI runs.
The test suite builds a fresh database from the migrations and seed. The API under test logs in as the
production `shop_app` role, so a missing GRANT fails in CI rather than in production.

## Deploy (Vercel + Supabase)

The Vercel project already has the Supabase integration, which provides `POSTGRES_URL`, `POSTGRES_URL_NON_POOLING`
and related variables. Steps 1–3 run from your machine against production; review the output of each.

1. **Migrate and seed** (direct connection, owner role):
   ```bash
   cd backend
   uv run --env-file .env.production.local python -m scripts.migrate --status   # dry look
   uv run --env-file .env.production.local python -m scripts.migrate --seed     # seed only if empty
   ```
   You can also run the **Migrate database** GitHub workflow, which needs the `MIGRATION_DATABASE_URL` secret.
2. **Least-privilege runtime role**:
   ```bash
   uv run --env-file .env.production.local python -m scripts.create_app_role
   ```
   This prints a pooled `DATABASE_URL` for `shop_app`. That role has no DDL rights and cannot edit the ledgers.
3. **Set Vercel environment variables** (Production and Preview):

   | Variable | Required | Notes |
   | --- | --- | --- |
   | `SESSION_SECRET` | yes | `openssl rand -base64 48`; signs session JWTs |
   | `CRON_SECRET` | yes | `openssl rand -hex 32`; protects `/svc/api/internal/jobs/run` |
   | `DATABASE_URL` | recommended | from step 2; falls back to `POSTGRES_URL` (the `postgres` role) |
   | `REDIS_URL` or `KV_URL` | recommended | Upstash Redis from the Vercel marketplace; without it each instance caches in memory |
   | `RESEND_API_KEY`, `EMAIL_FROM` | optional | real e-mail; otherwise notifications are recorded as `SIMULATED` |
4. **Deploy**: push to `main`.
5. **Schedules** (queue drain every minute, cart reminders, analytics, retention):
   ```bash
   CRON_SECRET=... uv run --env-file .env.production.local python -m scripts.setup_schedules \
       --base-url https://<your-production-domain>
   ```
   The secret is stored in Supabase Vault, so it never appears in `cron.job`.

## Repository layout

```
backend/
  app/                FastAPI app: routers, cache, queue, jobs (worker + handlers), security
  db/migrations/      0001–0006 SQL: schema, triggers/procedures, views/MVs, security
  db/seed.sql         demo data from the report (12 customers, 22 products, 78 orders)
  scripts/            migrate, create_app_role, setup_schedules
  tests/              business rules T1–T14 from the report + platform tests
frontend/
  app/(shop)/         storefront
  app/admin/          back office
  components/, lib/   UI kit, charts, API client
docs/ARCHITECTURE.md
vercel.json           services, rewrites, cron
docker-compose.yml    local Postgres (pgmq) + Redis (+ worker profile)
```
