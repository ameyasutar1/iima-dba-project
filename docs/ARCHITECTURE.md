# ShopSphere architecture

```
 Browser ──► Vercel edge (CDN) ──┬──► frontend service  (Next.js: storefront + /admin)
                                 └──► backend service   (FastAPI at /svc/api)
                                          │  psycopg pool (Supabase transaction pooler, role shop_app)
                                          ▼
                       Supabase Postgres 17 ── schema `shop` (private, RLS on)
                         · tables, triggers, procedures, views, materialized views
                         · pgmq queues  ◄── triggers publish events in the same transaction
                         · pg_cron ──► pg_net POST /svc/api/internal/jobs/run (every minute)
                                          │
                       Redis / Upstash ◄──┘ cache, rate limits, session revocation
```

## 1. The database is the system of record *and* the rule engine

The report's MySQL design was ported to PostgreSQL. It lives in a private `shop` schema, which PostgREST does not expose,
so the Supabase anon key cannot reach it. Business rules live in the database, so they hold for every client:
the API, the seed, a psql session or a future service.

| Rule | Where |
| --- | --- |
| Stock check, inactive products, insufficient stock | `trg_order_items_bi` (`SELECT … FOR UPDATE`) |
| Stock decrement + `SALE` ledger row | `trg_order_items_ai` |
| Status history on create / change | `trg_orders_ai`, `trg_orders_au` |
| Order life-cycle state machine | `trg_orders_bu`: PENDING→CONFIRMED→SHIPPED→DELIVERED; cancel only before shipping |
| Cancellation restocks + `CANCELLATION` ledger rows, refund | `trg_orders_au` |
| Reviews only by customers who received the product | `trg_reviews_bi` |
| Invoice amounts frozen after placement | `trg_orders_bu` |
| Low-stock alert when stock crosses the reorder level | `trg_products_stock_au` → `inventory.low_stock` event |
| Catalogue audit trail | `trg_audit_*` on products, coupons, categories, suppliers |
| Place order atomically (cart → order, coupon, GST, shipping, payment) | `sp_place_order` |
| Pricing, the single source of truth (quote = invoice) | `fn_quote_cart` |
| Status changes, restock, adjustments | `sp_update_order_status`, `sp_restock_product`, `sp_adjust_stock` |

The report's test cases T1–T14 are automated in `backend/tests/test_business_rules.py`.

Errors raised by the rules use SQLSTATE `P0001`. The API returns them as `422` with the database's message
unchanged, e.g. *"Only 2 units of X left"*. Unique, check and foreign-key violations map to friendly messages.

**Checkout concurrency.** `sp_place_order` takes a per-customer advisory lock and locks product rows in
`product_id` order, so concurrent checkouts cannot deadlock. A client `Idempotency-Key` (unique per customer)
makes a retry return the original order instead of placing a second one.

**Ledgers are append-only.** `shop_app` has no `UPDATE`/`DELETE` on `inventory_log`, `order_status_history`
or `audit_log`. `products.stock_qty` always equals the sum of the product's ledger rows; a test asserts this.

## 2. Queues: transactional outbox on pgmq

Triggers call `shop.emit_event()`, which runs `pgmq.send` **inside the business transaction**. An event exists
only if the order or stock change committed, and a committed change always has its event. This is the
outbox pattern without a separate outbox table or a dual write.

| Queue | Events | Consumer does |
| --- | --- | --- |
| `shop_orders` | `order.placed`, `order.status_changed` | customer notification + e-mail job; ops alert |
| `shop_inventory` | `inventory.low_stock` | ops reorder alert with supplier contact |
| `shop_engagement` | `cart.abandoned` (from `enqueue_abandoned_cart_reminders`) | reminder e-mail |
| `shop_email` | `email.send` | Resend API (or `SIMULATED` locally) |

- **At-least-once delivery, idempotent handlers.** Each notification has a unique `dedupe_key`, so a
  redelivered message has no effect.
- **Retries.** A failed message becomes visible again after `5·4^(n-1)` seconds (5 s, 20 s, 80 s …, capped at
  1 h). After 5 attempts it moves to `<queue>_dlq`. The System page lists dead letters and replays them.
- **Workers.** `run_once()` drains the queues within a time budget. Three things trigger it:
  - Supabase **pg_cron + pg_net** every minute (`scripts/setup_schedules.py`);
  - **Vercel Cron** daily, as a fallback;
  - the **Run workers now** button.
  For a long-running process, use `python -m app.jobs.worker` (docker compose profile `worker`).

## 3. Caching: four layers, each with explicit invalidation

| Layer | What | Freshness |
| --- | --- | --- |
| CDN (Vercel) | public catalog GETs: `s-maxage=60, stale-while-revalidate=300` | 60 s, served stale while revalidating |
| Redis / Upstash | catalog, product pages, coupons, dashboard, reports | soft TTL + stale-while-revalidate behind a `SET NX` lock; namespaced keys |
| Materialized views | `mv_product_sales`, `mv_monthly_revenue`, `mv_customer_stats` | `REFRESH … CONCURRENTLY`, debounced after order events and every 10 min |
| Browser | TanStack Query | 30 s `staleTime`; mutations invalidate exactly what they change |

- **Invalidation by namespace version.** Each key embeds `ns:<name>` (a Redis counter). A write bumps the
  counter (`INCR`), so all keys in that namespace become unreachable at once, without `SCAN`/`DEL`.
  Checkout bumps the namespaces of the products it touched; admin edits bump `catalog`.
- **Stampede protection.** In-process single-flight; one refresher per stale key across instances (`SET NX`);
  negative caching for 404s.
- **Fallback.** If Redis is down or not configured, an in-memory LRU takes over and requests keep working.
  Every response carries an `X-Cache: hit|miss|stale|bypass` header and a `Server-Timing` header.

## 4. Security

- **Database.**
  - The runtime role `shop_app` has DML only: no DDL, no ledger rewrites, an 8 s statement timeout and a 5 s lock timeout.
  - RLS is enabled on every table; `anon` / `authenticated` have no access to `shop`.
  - Analytics refresh runs through `SECURITY DEFINER` functions.
- **Sessions.**
  - HS256 JWTs in `httpOnly`, `Secure`, `SameSite=Lax` cookies; customer and admin sessions are separate cookies.
  - Logout revokes the token (`jti` denylist in Redis).
  - Passwords use PBKDF2-SHA256 with 600k iterations (Werkzeug-compatible, so the report's hashes still verify).
    Unknown users are checked against a constant dummy hash, so response timing does not reveal which accounts exist.
- **Request hardening.**
  - State-changing requests must be JSON, which cross-site forms cannot send.
  - Redis fixed-window rate limits on login, registration and checkout.
  - Strict security headers and CSP; OpenAPI docs are off in production.
- **Secrets.** `CRON_SECRET` protects the jobs endpoint; pg_cron reads it from Supabase Vault.

## 5. Serverless considerations

- The pool and the Redis client are created lazily and rebuilt if the event loop changes; Vercel reuses warm instances.
- The transaction pooler (port 6543) needs `prepare_threshold=None` (no server-side prepared statements).
- Migrations use the direct (non-pooled) connection. A checksum table detects edits to already-applied files,
  and an advisory lock prevents concurrent runs.
- Health: `/svc/api/health` (liveness) and `/svc/api/health/ready` (database, cache, queue backlog).
