"""Caching, queues/workers, authentication and authorization."""

from __future__ import annotations

import psycopg
import pytest

from tests.conftest import APP_URL, admin_login, default_address, fill_cart, login, register

API = "/svc/api"


# ---------------------------------------------------------------- caching
async def test_catalog_is_cached_and_cdn_cacheable(client):
    url = f"{API}/catalog/products?sort=price_asc&page_size=5"
    first = await client.get(url)
    second = await client.get(url)
    assert first.headers["x-cache"] == "MISS"
    assert second.headers["x-cache"] == "HIT"
    assert first.json() == second.json()
    assert "s-maxage=" in first.headers["cache-control"] and "public" in first.headers["cache-control"]


async def test_admin_edit_invalidates_catalog_and_product(client, make_client):
    shopper = await make_client()
    await shopper.get(f"{API}/catalog/products/9")
    assert (await shopper.get(f"{API}/catalog/products/9")).headers["x-cache"] == "HIT"

    await admin_login(client)
    product = next(p for p in (await client.get(f"{API}/admin/products")).json()["items"] if p["product_id"] == 9)
    body = {k: product[k] for k in ("sku", "name", "description", "category_id", "supplier_id", "unit_price",
                                    "reorder_level", "is_active")}
    body["unit_price"] = 549.0
    assert (await client.put(f"{API}/admin/products/9", json=body)).status_code == 200

    fresh = await shopper.get(f"{API}/catalog/products/9")
    assert fresh.headers["x-cache"] == "MISS" and fresh.json()["unit_price"] == 549.0


async def test_private_endpoints_are_never_cached(client):
    await register(client)
    r = await client.get(f"{API}/cart")
    assert r.headers["cache-control"] == "no-store"


async def test_negative_cache_for_missing_product(client):
    assert (await client.get(f"{API}/catalog/products/99999")).status_code == 404
    second = await client.get(f"{API}/catalog/products/99999")
    assert second.status_code == 404 and second.headers["x-cache"] == "HIT"


# ----------------------------------------------------------------- queues
async def test_order_events_flow_through_queue_to_email(client, make_client, sql):
    from app.jobs.worker import run_once
    await run_once()                                               # drain anything left by other tests
    me = await register(client)
    await fill_cart(client, {14: 1})
    order_id = (await client.post(f"{API}/checkout", json={"address_id": await default_address(client),
                                                           "method": "UPI"})).json()["order_id"]
    queued = sql.execute("select count(*) as n from pgmq.q_shop_orders "
                         "where message->>'order_id' = %s", (str(order_id),)).fetchone()["n"]
    assert queued == 1                                             # written by trigger, same transaction

    stats = await run_once()
    assert stats["by_type"].get("order.placed", 0) >= 1 and stats["by_type"].get("email.send", 0) >= 1
    n = sql.execute("select * from shop.notifications where ref_order_id = %s", (order_id,)).fetchone()
    assert n["template"] == "order_placed" and n["status"] == "SIMULATED" and n["recipient"] == me["email"]

    admin = await make_client()
    await admin_login(admin)
    await admin.post(f"{API}/admin/orders/{order_id}/status", json={"status": "SHIPPED", "tracking_no": "TST123"})
    await run_once()
    shipped = sql.execute("select body from shop.notifications where dedupe_key = %s",
                          (f"order_status:{order_id}:SHIPPED",)).fetchone()
    assert "TST123" in shipped["body"]


async def test_redelivered_event_does_not_duplicate_email(sql):
    from app import db, queue
    from app.jobs.worker import run_once
    oid = sql.execute("select order_id from shop.orders order by order_id limit 1").fetchone()["order_id"]
    async with db.transaction() as conn:
        for _ in range(2):                                         # same event delivered twice
            await queue.send(conn, queue.ORDERS, {"type": "order.placed", "order_id": oid})
    await run_once()
    n = sql.execute("select count(*) as n from shop.notifications where dedupe_key = %s",
                    (f"order_placed:{oid}",)).fetchone()["n"]
    assert n == 1


async def test_failing_job_retries_then_dead_letters(monkeypatch, sql):
    from app import db, queue
    from app.jobs import worker

    async def boom(_msg):
        raise RuntimeError("downstream exploded")

    monkeypatch.setitem(worker.HANDLERS, "inventory.low_stock", boom)
    monkeypatch.setattr(worker, "MAX_ATTEMPTS", 2)
    monkeypatch.setattr(worker, "backoff_seconds", lambda _n: 0)
    async with db.transaction() as conn:
        await queue.send(conn, queue.INVENTORY, {"type": "inventory.low_stock", "product_id": 1})

    await worker.run_once()          # attempt 1 -> retry, attempt 2 -> dead letter (same run, vt=0)
    dead = sql.execute("select message from pgmq.q_shop_inventory_dlq order by msg_id desc limit 1").fetchone()
    assert dead is not None and "downstream exploded" in dead["message"]["error"]
    assert sql.execute("select count(*) as n from pgmq.q_shop_inventory").fetchone()["n"] == 0


async def test_low_stock_crossing_publishes_event(sql):
    sql.execute("update shop.products set stock_qty = reorder_level + 1 where product_id = 22")
    sql.execute("select pgmq.purge_queue('shop_inventory')")
    sql.execute("update shop.products set stock_qty = reorder_level where product_id = 22")
    msg = sql.execute("select message from pgmq.q_shop_inventory").fetchone()
    assert msg["message"]["type"] == "inventory.low_stock" and msg["message"]["product_id"] == 22


async def test_cron_endpoint_requires_secret(client):
    assert (await client.post(f"{API}/internal/jobs/run")).status_code == 401
    ok = await client.post(f"{API}/internal/jobs/run", headers={"Authorization": "Bearer test-cron-secret"})
    assert ok.status_code == 200 and "processed" in ok.json()


# ------------------------------------------------------------------- auth
async def test_logout_revokes_session(client):
    await login(client)
    token = client.cookies.get("ss_session")
    await client.post(f"{API}/auth/logout")
    client.cookies.set("ss_session", token)                       # replay the old cookie
    assert (await client.get(f"{API}/cart")).status_code == 401


async def test_customers_cannot_see_each_others_orders(client, sql):
    other = sql.execute("select order_id from shop.orders where customer_id <> 1 limit 1").fetchone()["order_id"]
    await login(client)
    assert (await client.get(f"{API}/orders/{other}")).status_code == 404
    assert (await client.post(f"{API}/orders/{other}/cancel")).status_code == 404


async def test_admin_routes_need_admin_and_ops_is_limited(client, make_client):
    assert (await client.get(f"{API}/admin/dashboard")).status_code == 401
    await login(client)                                            # a customer cookie is not enough
    assert (await client.get(f"{API}/admin/dashboard")).status_code == 401
    ops = await make_client()
    await admin_login(ops, "ops")
    assert (await ops.get(f"{API}/admin/dashboard")).status_code == 200
    r = await ops.post(f"{API}/admin/products/1/restock", json={"qty": 5})
    assert r.status_code == 403


async def test_wrong_password_is_generic(client):
    r = await client.post(f"{API}/auth/login", json={"email": "nobody@example.com", "password": "x"})
    assert r.status_code == 401 and r.json()["error"]["message"] == "Invalid email or password."


async def test_form_posts_are_rejected(client):
    await login(client)
    r = await client.post(f"{API}/cart/items", content="product_id=1",
                          headers={"content-type": "application/x-www-form-urlencoded"})
    assert r.status_code == 403


async def test_reports_all_run(client):
    await admin_login(client)
    for rep in (await client.get(f"{API}/admin/reports")).json():
        r = await client.get(f"{API}/admin/reports/{rep['key']}")
        assert r.status_code == 200, (rep, r.text)
        if rep["key"] != "never_ordered":           # every seeded product has sold at least once
            assert r.json()["rows"], rep["key"]


async def test_dashboard_and_system_pages(client):
    await admin_login(client)
    d = (await client.get(f"{API}/admin/dashboard")).json()
    assert d["kpi"]["orders"] >= 78 and len(d["monthly"]) >= 6
    s = (await client.get(f"{API}/admin/system")).json()
    assert {q["queue_name"] for q in s["queues"]} >= {"shop_orders", "shop_email"}


# ------------------------------------------------------- least privilege
async def test_typo_tolerant_search_works_as_app_role(client):
    """pg_trgm lives in schema `extensions`; the app role needs USAGE on it (0006)."""
    r = await client.get("/svc/api/catalog/products", params={"q": "wirless ear"})
    assert r.status_code == 200, r.text
    assert any("BassPods" in p["name"] for p in r.json()["items"])


def test_app_role_cannot_rewrite_ledgers_or_ddl(database):
    with psycopg.connect(APP_URL, autocommit=True) as conn:
        assert conn.execute("select current_user").fetchone()[0] == "shop_app"
        for stmt in ("update shop.inventory_log set change_qty = 0",
                     "delete from shop.order_status_history",
                     "delete from shop.audit_log",
                     "create table shop.evil (id int)",
                     "drop table shop.orders"):
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                conn.execute(stmt)


async def test_missing_session_secret_degrades_instead_of_crashing(client, monkeypatch):
    """Production without SESSION_SECRET: catalogue works, sign-in is 503, readiness reports it."""
    from app.config import Settings, get_settings
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.delenv("SESSION_SECRET", raising=False)
    prod = Settings(_env_file=None)
    assert prod.is_production and prod.session_secret is None
    assert any("SESSION_SECRET" in p for p in prod.config_problems)

    monkeypatch.setattr(get_settings(), "session_secret", None)
    assert (await client.get(f"{API}/catalog/products")).status_code == 200
    r = await client.post(f"{API}/auth/login", json={"email": "aarav.sharma@example.com", "password": "password123"})
    assert r.status_code == 503 and r.json()["error"]["code"] == "auth_unconfigured"
    ready = await client.get(f"{API}/health/ready")
    assert ready.status_code == 503 and ready.json()["checks"]["config"]["ok"] is False
