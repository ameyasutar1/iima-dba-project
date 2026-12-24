"""Signed-in customer: cart, checkout, orders, account."""

from __future__ import annotations

import uuid

import psycopg
from fastapi import APIRouter, Depends, Header, Query

from app import db
from app.cache import get_cache, ns_product
from app.deps import csrf_guard, current_customer
from app.errors import AppError, NotFound
from app.ratelimit import enforce
from app.schemas import AddressIn, CartItemIn, CartQtyIn, CheckoutIn, QuoteIn
from app.security import Session

router = APIRouter(tags=["shop"], dependencies=[Depends(csrf_guard)])


# ----------------------------------------------------------------------- cart
async def load_cart(customer_id: int, conn: psycopg.AsyncConnection | None = None) -> dict:
    items = await db.fetch_all(
        """select c.product_id, c.quantity, p.name, p.sku, p.unit_price, p.stock_qty, p.is_active,
                  (c.quantity * p.unit_price)::numeric(12,2) as line_total, cat.name as category
             from shop.cart_items c
             join shop.products p on p.product_id = c.product_id
             join shop.categories cat on cat.category_id = p.category_id
            where c.customer_id = %s order by c.added_at, c.product_id""", (customer_id,), conn)
    subtotal = sum(float(i["line_total"]) for i in items)
    return {"items": items, "subtotal": round(subtotal, 2), "count": sum(i["quantity"] for i in items),
            "issues": [f'Only {i["stock_qty"]} of "{i["name"]}" left' for i in items
                       if i["is_active"] and i["quantity"] > i["stock_qty"]]
                      + [f'"{i["name"]}" is no longer available' for i in items if not i["is_active"]]}


@router.get("/cart")
async def get_cart(sess: Session = Depends(current_customer)):
    return await load_cart(sess.sub)


@router.post("/cart/items")
async def add_to_cart(body: CartItemIn, sess: Session = Depends(current_customer)):
    async with db.transaction() as conn:
        active = await db.fetch_val("select is_active from shop.products where product_id = %s",
                                    (body.product_id,), conn)
        if not active:
            raise NotFound("That product is not available.")
        await db.execute(
            """insert into shop.cart_items (customer_id, product_id, quantity) values (%s, %s, %s)
               on conflict (customer_id, product_id)
               do update set quantity = least(shop.cart_items.quantity + excluded.quantity, 20)""",
            (sess.sub, body.product_id, body.quantity), conn)
        return await load_cart(sess.sub, conn)


@router.put("/cart/items/{product_id}")
async def set_quantity(product_id: int, body: CartQtyIn, sess: Session = Depends(current_customer)):
    async with db.transaction() as conn:
        if body.quantity == 0:
            await db.execute("delete from shop.cart_items where customer_id = %s and product_id = %s",
                             (sess.sub, product_id), conn)
        else:
            await db.execute("update shop.cart_items set quantity = %s where customer_id = %s and product_id = %s",
                             (body.quantity, sess.sub, product_id), conn)
        return await load_cart(sess.sub, conn)


@router.delete("/cart/items/{product_id}")
async def remove_item(product_id: int, sess: Session = Depends(current_customer)):
    async with db.transaction() as conn:
        await db.execute("delete from shop.cart_items where customer_id = %s and product_id = %s",
                         (sess.sub, product_id), conn)
        return await load_cart(sess.sub, conn)


# ------------------------------------------------------------------- checkout
@router.get("/checkout")
async def checkout_context(sess: Session = Depends(current_customer)):
    async with db.transaction() as conn:
        cart = await load_cart(sess.sub, conn)
        addresses = await db.fetch_all(
            "select * from shop.addresses where customer_id = %s order by is_default desc, address_id",
            (sess.sub,), conn)
        coupons = await db.fetch_all(
            """select code, description, discount_pct, min_order_amt from shop.coupons
                where is_active and shop.biz_today() between valid_from and valid_to order by discount_pct""",
            None, conn)
    return {"cart": cart, "addresses": addresses, "coupons": coupons}


@router.post("/checkout/quote")
async def quote(body: QuoteIn, sess: Session = Depends(current_customer)):
    """Live price preview: the same fn_quote_cart that sp_place_order uses."""
    return await db.fetch_one("select * from shop.fn_quote_cart(%s, %s)", (sess.sub, body.coupon))


@router.post("/checkout", status_code=201)
async def place_order(body: CheckoutIn, sess: Session = Depends(current_customer),
                      idempotency_key: str | None = Header(None, alias="Idempotency-Key")):
    await enforce("checkout", str(sess.sub), limit=10, window_seconds=60)
    key = None
    if idempotency_key:
        try:
            key = uuid.UUID(idempotency_key)
        except ValueError as exc:
            raise AppError("Idempotency-Key must be a UUID.", status=400) from exc

    async with db.transaction() as conn:
        order_id = await db.fetch_val("select shop.sp_place_order(%s, %s, %s, %s, %s)",
                                      (sess.sub, body.address_id, body.coupon, body.method, key), conn)
        product_ids = [r["product_id"] for r in await db.fetch_all(
            "select product_id from shop.order_items where order_id = %s", (order_id,), conn)]
        order = await db.fetch_one(
            "select order_id, status, total, payment_status from shop.v_order_summary where order_id = %s",
            (order_id,), conn)
    # committed: stock changed for these products -> drop their cached pages
    await get_cache().invalidate(*(ns_product(p) for p in product_ids))
    return order


# --------------------------------------------------------------------- orders
async def load_order(order_id: int, conn: psycopg.AsyncConnection) -> dict | None:
    order = await db.fetch_one("select * from shop.v_order_summary where order_id = %s", (order_id,), conn)
    if order is None:
        return None
    order["items"] = await db.fetch_all(
        """select oi.product_id, oi.quantity, oi.unit_price, oi.line_total, p.name, p.sku
             from shop.order_items oi join shop.products p on p.product_id = oi.product_id
            where oi.order_id = %s order by p.name""", (order_id,), conn)
    order["history"] = await db.fetch_all(
        """select old_status, new_status, changed_by, changed_at from shop.order_status_history
            where order_id = %s order by changed_at, history_id""", (order_id,), conn)
    order["shipment"] = await db.fetch_one(
        "select carrier, tracking_no, shipped_at, delivered_at from shop.shipments where order_id = %s",
        (order_id,), conn)
    order["payment"] = await db.fetch_one(
        "select method, amount, status, txn_ref, paid_at from shop.payments where order_id = %s",
        (order_id,), conn)
    order["address"] = await db.fetch_one(
        """select a.label, a.line1, a.line2, a.city, a.state, a.postal_code, a.country
             from shop.addresses a join shop.orders o on o.shipping_address_id = a.address_id
            where o.order_id = %s""", (order_id,), conn)
    return order


@router.get("/orders")
async def my_orders(sess: Session = Depends(current_customer),
                    page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100)):
    rows = await db.fetch_all(
        """select *, count(*) over () as total_count from shop.v_order_summary
            where customer_id = %s order by order_date desc limit %s offset %s""",
        (sess.sub, page_size, (page - 1) * page_size))
    total = rows[0]["total_count"] if rows else 0
    return {"items": rows, "total": total, "page": page, "page_size": page_size}


@router.get("/orders/{order_id}")
async def my_order(order_id: int, sess: Session = Depends(current_customer)):
    async with db.transaction() as conn:
        order = await load_order(order_id, conn)
        if order is None or order["customer_id"] != sess.sub:      # never reveal other customers' orders
            raise NotFound("Order not found.")
        order["notifications"] = await db.fetch_all(
            """select template, subject, status, created_at, sent_at from shop.notifications
                where ref_order_id = %s and audience = 'CUSTOMER' order by created_at""", (order_id,), conn)
    return order


@router.post("/orders/{order_id}/cancel")
async def cancel_order(order_id: int, sess: Session = Depends(current_customer)):
    async with db.transaction() as conn:
        owner = await db.fetch_val("select customer_id from shop.orders where order_id = %s", (order_id,), conn)
        if owner != sess.sub:
            raise NotFound("Order not found.")
        await db.execute("select shop.sp_update_order_status(%s, 'CANCELLED', 'customer')", (order_id,), conn)
        product_ids = [r["product_id"] for r in await db.fetch_all(
            "select product_id from shop.order_items where order_id = %s", (order_id,), conn)]
    await get_cache().invalidate(*(ns_product(p) for p in product_ids))
    return {"order_id": order_id, "status": "CANCELLED"}


# -------------------------------------------------------------------- account
@router.get("/account")
async def account(sess: Session = Depends(current_customer)):
    async with db.transaction() as conn:
        profile = await db.fetch_one(
            "select customer_id, first_name, last_name, email, phone, created_at from shop.customers "
            "where customer_id = %s", (sess.sub,), conn)
        stats = await db.fetch_one(
            "select total_orders, lifetime_value, last_order_date, segment from shop.v_customer_stats "
            "where customer_id = %s", (sess.sub,), conn)
        addresses = await db.fetch_all(
            "select * from shop.addresses where customer_id = %s order by is_default desc, address_id",
            (sess.sub,), conn)
        notifications = await db.fetch_all(
            """select notification_id, template, subject, body, status, ref_order_id, created_at, sent_at
                 from shop.notifications where customer_id = %s and audience = 'CUSTOMER'
                order by created_at desc limit 20""", (sess.sub,), conn)
    return {"profile": profile, "stats": stats, "addresses": addresses, "notifications": notifications}


@router.post("/account/addresses", status_code=201)
async def add_address(body: AddressIn, sess: Session = Depends(current_customer)):
    async with db.transaction() as conn:
        if body.is_default:
            await db.execute("update shop.addresses set is_default = false where customer_id = %s and is_default",
                             (sess.sub,), conn)
        return await db.fetch_one(
            """insert into shop.addresses (customer_id, label, line1, line2, city, state, postal_code, is_default)
               values (%s, %s, %s, %s, %s, %s, %s, %s) returning *""",
            (sess.sub, body.label or "Home", body.line1, body.line2 or None, body.city, body.state,
             body.postal_code, body.is_default), conn)


@router.post("/account/addresses/{address_id}/default")
async def make_default(address_id: int, sess: Session = Depends(current_customer)):
    async with db.transaction() as conn:
        owned = await db.fetch_val("select 1 from shop.addresses where address_id = %s and customer_id = %s",
                                   (address_id, sess.sub), conn)
        if not owned:
            raise NotFound("Address not found.")
        await db.execute("update shop.addresses set is_default = false where customer_id = %s and is_default",
                         (sess.sub,), conn)
        await db.execute("update shop.addresses set is_default = true where address_id = %s", (address_id,), conn)
    return {"ok": True}


@router.delete("/account/addresses/{address_id}")
async def delete_address(address_id: int, sess: Session = Depends(current_customer)):
    async with db.transaction() as conn:
        row = await db.fetch_one("select is_default from shop.addresses where address_id = %s and customer_id = %s",
                                 (address_id, sess.sub), conn)
        if row is None:
            raise NotFound("Address not found.")
        if row["is_default"]:
            raise AppError("Make another address the default before deleting this one.", status=409,
                           code="conflict")
        await db.execute("delete from shop.addresses where address_id = %s", (address_id,), conn)  # FK guards orders
    return {"ok": True}
