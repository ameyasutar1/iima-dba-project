"""Event handlers for the queue worker.

Every handler is idempotent: delivery is at-least-once, so the same event may
arrive twice (e.g. a worker dies after doing the work but before deleting the
message). Notifications carry a unique dedupe_key, and the email row is only
sent if it is not already SENT/SIMULATED.

A notification is written and its email job enqueued in ONE transaction
(outbox), so an email is never queued for a row that does not exist and a row
is never left without its email job.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime

import httpx
import psycopg

from app import db, queue
from app.cache import NS_ADMIN, get_cache, ns_product
from app.config import get_settings

log = logging.getLogger("shopsphere.jobs")


def inr(amount) -> str:
    return f"Rs {float(amount):,.2f}"


async def create_notification(conn: psycopg.AsyncConnection, *, audience: str, customer_id: int | None,
                              recipient: str, template: str, subject: str, body: str, dedupe_key: str,
                              ref_order_id: int | None = None) -> int | None:
    nid = await db.fetch_val(
        """insert into shop.notifications (audience, customer_id, recipient, template, subject, body,
                                           dedupe_key, ref_order_id)
           values (%s, %s, %s, %s, %s, %s, %s, %s)
           on conflict (dedupe_key) do nothing
           returning notification_id""",
        (audience, customer_id, recipient, template, subject, body, dedupe_key, ref_order_id), conn)
    if nid is not None:
        await queue.send(conn, queue.EMAIL, {"type": "email.send", "notification_id": nid})
    return nid


async def _order_context(conn: psycopg.AsyncConnection, order_id: int) -> dict | None:
    order = await db.fetch_one(
        """select o.order_id, o.status, o.total, o.customer_id, c.first_name, c.email,
                  p.method as payment_method, p.status as payment_status, s.carrier, s.tracking_no
             from shop.orders o
             join shop.customers c on c.customer_id = o.customer_id
             left join shop.payments p on p.order_id = o.order_id
             left join shop.shipments s on s.order_id = o.order_id
            where o.order_id = %s""", (order_id,), conn)
    if order:
        order["items"] = await db.fetch_all(
            """select oi.product_id, p.name, oi.quantity, oi.line_total
                 from shop.order_items oi join shop.products p on p.product_id = oi.product_id
                where oi.order_id = %s order by p.name""", (order_id,), conn)
    return order


def _lines(items: list[dict]) -> str:
    return "\n".join(f"  - {i['name']} x {i['quantity']}  ({inr(i['line_total'])})" for i in items)


# --------------------------------------------------------------- order events
async def on_order_placed(msg: dict) -> None:
    base = get_settings().base_url
    async with db.transaction() as conn:
        o = await _order_context(conn, msg["order_id"])
        if o is None:
            return                                   # order was deleted: nothing to say
        cod = o["payment_method"] == "COD"
        await create_notification(
            conn, audience="CUSTOMER", customer_id=o["customer_id"], recipient=o["email"],
            template="order_placed", ref_order_id=o["order_id"], dedupe_key=f"order_placed:{o['order_id']}",
            subject=f"Order #{o['order_id']} received - {inr(o['total'])}",
            body=(f"Hi {o['first_name']},\n\nThanks for shopping with ShopSphere! We received your order "
                  f"#{o['order_id']}:\n\n{_lines(o['items'])}\n\nTotal: {inr(o['total'])} "
                  f"({'pay on delivery' if cod else 'paid by ' + o['payment_method']}).\n\n"
                  f"Track it here: {base}/orders/{o['order_id']}\n"))
    await get_cache().invalidate(NS_ADMIN, *(ns_product(i["product_id"]) for i in o["items"]))


STATUS_COPY = {
    "CONFIRMED": ("order_confirmed", "Order #{id} confirmed",
                  "Good news, {name}: your order #{id} is confirmed and is being packed."),
    "SHIPPED": ("order_shipped", "Order #{id} has shipped",
                "Your order #{id} is on its way with {carrier} (tracking number {tracking})."),
    "DELIVERED": ("order_delivered", "Order #{id} delivered",
                  "Your order #{id} was delivered. Enjoy! You can now review what you bought: {base}/orders/{id}"),
    "CANCELLED": ("order_cancelled", "Order #{id} cancelled",
                  "Your order #{id} was cancelled. {refund}"),
}


async def on_order_status_changed(msg: dict) -> None:
    new = msg["new_status"]
    if new not in STATUS_COPY:
        return
    template, subject, body = STATUS_COPY[new]
    async with db.transaction() as conn:
        o = await _order_context(conn, msg["order_id"])
        if o is None:
            return
        refund = ("A refund of " + inr(o["total"]) + " is on its way to your original payment method."
                  if o["payment_status"] == "REFUNDED" else "No payment was taken.")
        fields = {"id": o["order_id"], "name": o["first_name"], "carrier": o["carrier"] or "our courier",
                  "tracking": o["tracking_no"] or "-", "base": get_settings().base_url, "refund": refund}
        await create_notification(
            conn, audience="CUSTOMER", customer_id=o["customer_id"], recipient=o["email"], template=template,
            ref_order_id=o["order_id"], dedupe_key=f"order_status:{o['order_id']}:{new}",
            subject=subject.format(**fields), body=f"Hi {o['first_name']},\n\n" + body.format(**fields) + "\n")
    await get_cache().invalidate(NS_ADMIN)


# ----------------------------------------------------------- inventory events
async def on_low_stock(msg: dict) -> None:
    today = datetime.now(UTC).date().isoformat()
    async with db.transaction() as conn:
        p = await db.fetch_one(
            """select p.product_id, p.sku, p.name, p.stock_qty, p.reorder_level, s.name as supplier,
                      s.contact_email as supplier_email
                 from shop.products p left join shop.suppliers s on s.supplier_id = p.supplier_id
                where p.product_id = %s""", (msg["product_id"],), conn)
        if p is None or p["stock_qty"] > p["reorder_level"]:
            return                                    # restocked since: alert no longer true
        suggested = max(p["reorder_level"] * 3 - p["stock_qty"], p["reorder_level"])
        await create_notification(
            conn, audience="ADMIN", customer_id=None, recipient=get_settings().ops_email,
            template="low_stock", dedupe_key=f"low_stock:{p['product_id']}:{today}",
            subject=f"Low stock: {p['sku']} {p['name']} ({p['stock_qty']} left)",
            body=(f"{p['name']} ({p['sku']}) is down to {p['stock_qty']} units "
                  f"(reorder level {p['reorder_level']}).\n\nSupplier: {p['supplier'] or 'n/a'} "
                  f"<{p['supplier_email'] or 'no email on file'}>\nSuggested reorder: {suggested} units.\n"))
    await get_cache().invalidate(NS_ADMIN)


# ---------------------------------------------------------- engagement events
async def on_cart_abandoned(msg: dict) -> None:
    today = datetime.now(UTC).date().isoformat()
    async with db.transaction() as conn:
        c = await db.fetch_one("select customer_id, first_name, email from shop.customers where customer_id = %s",
                               (msg["customer_id"],), conn)
        items = await db.fetch_all(
            """select p.name, c.quantity, (c.quantity * p.unit_price) as line_total
                 from shop.cart_items c join shop.products p on p.product_id = c.product_id
                where c.customer_id = %s and p.is_active order by p.name""", (msg["customer_id"],), conn)
        if c is None or not items:
            return                                    # checked out or emptied since
        await create_notification(
            conn, audience="CUSTOMER", customer_id=c["customer_id"], recipient=c["email"],
            template="cart_abandoned", dedupe_key=f"cart_abandoned:{c['customer_id']}:{today}",
            subject="You left something in your cart",
            body=(f"Hi {c['first_name']},\n\nYour cart is waiting:\n\n{_lines(items)}\n\n"
                  f"Pick up where you left off: {get_settings().base_url}/cart\n"))


# ---------------------------------------------------------------------- email
class EmailError(Exception):
    pass


async def deliver(n: dict) -> tuple[str, str | None]:
    """Send through Resend if configured; otherwise record a simulated send."""
    key = get_settings().resend_api_key
    if not key:
        return "SIMULATED", None
    async with httpx.AsyncClient(timeout=10) as client:
        r = await client.post("https://api.resend.com/emails", headers={"Authorization": f"Bearer {key}"},
                              json={"from": get_settings().email_from, "to": [n["recipient"]],
                                    "subject": n["subject"], "text": n["body"]})
    if r.status_code >= 500 or r.status_code == 429:
        raise EmailError(f"provider temporarily failed: {r.status_code}")      # retry
    if r.status_code >= 400:
        return "FAILED", None                                                 # permanent: don't retry
    return "SENT", r.json().get("id")


async def on_email_send(msg: dict) -> None:
    failure: Exception | None = None
    async with db.transaction() as conn:
        # SKIP LOCKED: if another worker is sending this very row, let it finish
        n = await db.fetch_one(
            "select * from shop.notifications where notification_id = %s for update skip locked",
            (msg["notification_id"],), conn)
        if n is None or n["status"] in ("SENT", "SIMULATED", "FAILED"):
            return                                    # already handled (duplicate delivery) or in flight
        try:
            status, provider_id = await deliver(n)
        except Exception as exc:
            failure = exc
        else:
            await db.execute(
                """update shop.notifications
                      set status = %s, provider_message_id = %s, attempts = attempts + 1,
                          sent_at = case when %s in ('SENT','SIMULATED') then now() end, last_error = null
                    where notification_id = %s""",
                (status, provider_id, status, n["notification_id"]), conn)
            log.info("email %s -> %s (%s)", n["template"], n["recipient"], status, extra={"job": "email.send"})
            return
    # record the failed attempt in its own transaction, then let the worker schedule a retry
    await db.execute("update shop.notifications set attempts = attempts + 1, last_error = %s "
                     "where notification_id = %s", (str(failure)[:500], n["notification_id"]))
    raise failure


HANDLERS = {
    "order.placed": on_order_placed,
    "order.status_changed": on_order_status_changed,
    "inventory.low_stock": on_low_stock,
    "cart.abandoned": on_cart_abandoned,
    "email.send": on_email_send,
}
