"""The DDA report's test plan (T1-T14), run against the real database."""

from __future__ import annotations

import asyncio
import uuid

import psycopg
import pytest

from tests.conftest import admin_login, default_address, fill_cart, login, register

API = "/svc/api"


def stock(sql, pid: int) -> int:
    return sql.execute("select stock_qty from shop.products where product_id = %s", (pid,)).fetchone()["stock_qty"]


async def test_t1_place_order_upi_with_coupon(client, sql):
    await register(client)
    await fill_cart(client, {17: 1, 18: 2})                       # 899 + 2*649 = 2197
    before = {17: stock(sql, 17), 18: stock(sql, 18)}
    r = await client.post(f"{API}/checkout", json={"address_id": await default_address(client),
                                                   "method": "UPI", "coupon": "WELCOME10"})
    assert r.status_code == 201, r.text
    order = r.json()
    assert order["status"] == "CONFIRMED" and order["payment_status"] == "SUCCESS"
    row = sql.execute("select * from shop.orders where order_id = %s", (order["order_id"],)).fetchone()
    assert float(row["subtotal"]) == 2197.0
    assert float(row["discount"]) == 219.70                       # 10%
    assert float(row["tax"]) == round((2197 - 219.70) * 0.18, 2)  # 18% GST after discount
    assert float(row["shipping_fee"]) == 0                        # net >= 999
    assert stock(sql, 17) == before[17] - 1 and stock(sql, 18) == before[18] - 2
    assert (await client.get(f"{API}/cart")).json()["count"] == 0
    ledger = sql.execute("select product_id, change_qty from shop.inventory_log where ref_order_id = %s "
                         "and reason = 'SALE' order by product_id", (order["order_id"],)).fetchall()
    assert [(r["product_id"], r["change_qty"]) for r in ledger] == [(17, -1), (18, -2)]


async def test_t2_oversell_rolls_back_everything(client, sql):
    await register(client)
    sql.execute("update shop.products set stock_qty = 2 where product_id = 21")   # test-only arrangement
    await fill_cart(client, {19: 1, 21: 5})
    orders_before = sql.execute("select count(*) as n from shop.orders").fetchone()["n"]
    r = await client.post(f"{API}/checkout", json={"address_id": await default_address(client), "method": "CARD"})
    assert r.status_code == 422
    assert r.json()["error"]["message"].startswith('Insufficient stock for "Adjustable Dumbbells 20kg"')
    assert sql.execute("select count(*) as n from shop.orders").fetchone()["n"] == orders_before
    assert (await client.get(f"{API}/cart")).json()["count"] == 6          # cart untouched
    assert stock(sql, 21) == 2


async def test_t3_expired_coupon(client):
    await register(client)
    await fill_cart(client, {4: 1})
    r = await client.post(f"{API}/checkout/quote", json={"coupon": "SUMMER25"})
    assert r.status_code == 422 and r.json()["error"]["message"] == "Coupon is invalid or expired"


async def test_t4_coupon_minimum_order(client):
    await register(client)
    await fill_cart(client, {9: 1})
    r = await client.post(f"{API}/checkout", json={"address_id": await default_address(client),
                                                   "method": "COD", "coupon": "festive20"})
    assert r.status_code == 422
    assert r.json()["error"]["message"] == "Coupon requires a minimum order of Rs 5000.00"


async def test_t5_shipped_to_delivered_collects_cod(client, make_client, sql):
    await register(client)
    await fill_cart(client, {16: 2})
    order_id = (await client.post(f"{API}/checkout", json={"address_id": await default_address(client),
                                                           "method": "COD"})).json()["order_id"]
    admin = await make_client()
    await admin_login(admin)
    for status in ("CONFIRMED", "SHIPPED", "DELIVERED"):
        r = await admin.post(f"{API}/admin/orders/{order_id}/status", json={"status": status, "carrier": "Ekart"})
        assert r.status_code == 200, r.text
    ship = sql.execute("select * from shop.shipments where order_id = %s", (order_id,)).fetchone()
    pay = sql.execute("select * from shop.payments where order_id = %s", (order_id,)).fetchone()
    assert ship["carrier"] == "Ekart" and ship["delivered_at"] is not None
    assert pay["status"] == "SUCCESS" and pay["txn_ref"].startswith("COD")
    hist = sql.execute("select old_status, new_status, changed_by from shop.order_status_history "
                       "where order_id = %s order by history_id", (order_id,)).fetchall()
    assert [h["new_status"] for h in hist] == ["PENDING", "CONFIRMED", "SHIPPED", "DELIVERED"]
    assert hist[-1]["changed_by"] == "admin:admin"


def test_t6_illegal_transition_rejected_in_sql(sql):
    delivered = sql.execute("select order_id from shop.orders where status = 'DELIVERED' limit 1").fetchone()
    with pytest.raises(psycopg.errors.RaiseException, match="Illegal status transition DELIVERED -> PENDING"):
        sql.execute("update shop.orders set status = 'PENDING' where order_id = %s", (delivered["order_id"],))


async def test_t7_cancel_restores_stock_and_refunds(client, sql):
    await register(client)
    await fill_cart(client, {8: 2})
    before = stock(sql, 8)
    order_id = (await client.post(f"{API}/checkout", json={"address_id": await default_address(client),
                                                           "method": "CARD"})).json()["order_id"]
    assert stock(sql, 8) == before - 2
    r = await client.post(f"{API}/orders/{order_id}/cancel")
    assert r.status_code == 200, r.text
    assert stock(sql, 8) == before
    assert sql.execute("select status from shop.payments where order_id = %s", (order_id,)).fetchone()["status"] \
        == "REFUNDED"
    rows = sql.execute("select change_qty from shop.inventory_log where ref_order_id = %s and reason = "
                       "'CANCELLATION'", (order_id,)).fetchall()
    assert [r["change_qty"] for r in rows] == [2]
    again = await client.post(f"{API}/orders/{order_id}/cancel")
    assert again.status_code == 422 and "already CANCELLED" in again.json()["error"]["message"]


async def test_t8_review_requires_delivery(client):
    await register(client)
    r = await client.post(f"{API}/catalog/products/5/reviews", json={"rating": 5})
    assert r.status_code == 422
    assert r.json()["error"]["message"] == "You can only review products from your delivered orders"


async def test_t9_review_only_once(client):
    await login(client, "aarav.sharma@example.com")             # received product 2 and reviewed it in the seed
    r = await client.post(f"{API}/catalog/products/2/reviews", json={"rating": 3, "comment": "again"})
    assert r.status_code == 409 and r.json()["error"]["message"] == "You have already reviewed this product."


async def test_t10_duplicate_email(client):
    r = await client.post(f"{API}/auth/register", json={
        "first_name": "A", "last_name": "B", "email": "Aarav.Sharma@example.com", "password": "password123",
        "line1": "x street", "city": "Pune", "state": "MH", "postal_code": "411001"})
    assert r.status_code == 409 and r.json()["error"]["message"] == "An account with this email already exists."


async def test_t11_coupon_check_constraint(client):
    await admin_login(client)
    r = await client.post(f"{API}/admin/coupons", json={"code": "HUGE95", "discount_pct": 95, "min_order_amt": 0,
                                                       "valid_from": "2026-01-01", "valid_to": "2026-12-31"})
    assert r.status_code == 422
    assert r.json()["error"]["constraint"] == "chk_coupon_pct"


def test_t12_category_with_products_cannot_be_deleted(sql):
    with pytest.raises(psycopg.errors.ForeignKeyViolation, match="fk_product_category"):
        sql.execute("delete from shop.categories where category_id = 8")


async def test_t13_two_buyers_last_unit(make_client, sql):
    sql.execute("update shop.products set stock_qty = 1 where product_id = 13")
    a, b = await make_client(), await make_client()
    await register(a)
    await register(b)
    await fill_cart(a, {13: 1})
    await fill_cart(b, {13: 1})
    addr_a, addr_b = await default_address(a), await default_address(b)
    results = await asyncio.gather(
        a.post(f"{API}/checkout", json={"address_id": addr_a, "method": "UPI"}),
        b.post(f"{API}/checkout", json={"address_id": addr_b, "method": "UPI"}))
    codes = sorted(r.status_code for r in results)
    assert codes == [201, 422], [r.text for r in results]
    loser = next(r for r in results if r.status_code == 422)
    assert loser.json()["error"]["message"].startswith("Insufficient stock")
    assert stock(sql, 13) == 0


async def test_t14_sql_injection_is_literal(client, sql):
    active = sql.execute("select count(*) as n from shop.products where is_active").fetchone()["n"]
    # Treated as text: the words are searched for, the predicate is not widened to "every row"
    r = await client.get(f"{API}/catalog/products", params={"q": "zzz' OR '1'='1", "page_size": 60})
    assert r.status_code == 200 and r.json()["total"] < active
    r = await client.get(f"{API}/catalog/products", params={"q": "'; drop table shop.products; --"})
    assert r.status_code == 200
    assert sql.execute("select count(*) as n from shop.products").fetchone()["n"] >= active


# ---------------------------------------------------------------- additions
async def test_checkout_is_idempotent(client, sql):
    await register(client)
    await fill_cart(client, {20: 1})
    key = str(uuid.uuid4())
    body = {"address_id": await default_address(client), "method": "UPI"}
    first = await client.post(f"{API}/checkout", json=body, headers={"Idempotency-Key": key})
    second = await client.post(f"{API}/checkout", json=body, headers={"Idempotency-Key": key})
    assert first.status_code == second.status_code == 201
    assert first.json()["order_id"] == second.json()["order_id"]


def test_invoice_amounts_are_frozen(sql):
    oid = sql.execute("select order_id from shop.orders where discount > 0 limit 1").fetchone()["order_id"]
    with pytest.raises(psycopg.errors.RaiseException, match="frozen at checkout"):
        sql.execute("update shop.orders set discount = 0, total = subtotal + tax + shipping_fee "
                    "where order_id = %s", (oid,))


def test_only_one_default_address(sql):
    with pytest.raises(psycopg.errors.UniqueViolation):
        sql.execute("update shop.addresses set is_default = true where customer_id = 3")


def test_stock_ledger_always_balances(sql):
    # 13, 21 and 22 have their stock force-set by other tests (bypassing the ledger on purpose)
    bad = sql.execute("""select p.product_id from shop.products p
                          where p.product_id not in (13, 21, 22)
                            and p.stock_qty <> (select coalesce(sum(change_qty), 0)
                                                  from shop.inventory_log l where l.product_id = p.product_id)""")
    assert bad.fetchall() == []


async def test_stock_adjustment_needs_reason_and_cannot_go_negative(client):
    await admin_login(client)
    r = await client.post(f"{API}/admin/products/3/adjust", json={"delta": -100000, "note": "stock take"})
    assert r.status_code == 422 and "negative" in r.json()["error"]["message"]
