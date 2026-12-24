"""Back office: dashboard, order processing, catalogue & inventory, customers,
coupons, SQL reports, and a system page for queues, cache and analytics."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app import db, queue
from app.cache import NS_ADMIN, NS_CATALOG, NS_COUPONS, get_cache, ns_product
from app.deps import csrf_guard, current_admin, require_full_admin
from app.errors import NotFound
from app.routers.shop import load_order
from app.schemas import AdjustIn, CouponIn, ProductIn, RestockIn, StatusUpdateIn
from app.security import Session

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(csrf_guard)])

NEXT_STATUS = {          # mirrors the state machine enforced by trigger trg_orders_bu
    "PENDING": ["CONFIRMED", "CANCELLED"],
    "CONFIRMED": ["SHIPPED", "CANCELLED"],
    "SHIPPED": ["DELIVERED"],
    "DELIVERED": [],
    "CANCELLED": [],
}
STATUS_ORDER = "array_position(array['PENDING','CONFIRMED','SHIPPED','DELIVERED','CANCELLED']::text[], status::text)"


def actor(sess: Session) -> str:
    return f"{sess.role}:{sess.name}"


# ------------------------------------------------------------------ dashboard
@router.get("/dashboard")
async def dashboard(_: Session = Depends(current_admin)):
    async def load():
        async with db.transaction() as conn:
            kpi = await db.fetch_one(
                """select (select coalesce(sum(total), 0) from shop.orders where status <> 'CANCELLED') as revenue,
                          (select count(*) from shop.orders)::int                                     as orders,
                          (select round(avg(total), 2) from shop.orders where status <> 'CANCELLED')  as aov,
                          (select count(*) from shop.customers)::int                                  as customers,
                          (select count(*) from shop.orders where status in ('PENDING','CONFIRMED'))::int
                                                                                                      as to_process,
                          (select count(*) from shop.v_low_stock)::int                                as low_stock,
                          (select coalesce(sum(total), 0) from shop.orders
                            where status <> 'CANCELLED'
                              and order_date >= date_trunc('month', now() at time zone 'Asia/Kolkata')
                                                at time zone 'Asia/Kolkata')                          as revenue_mtd""",
                None, conn)
            return {
                "kpi": kpi,
                "monthly": await db.fetch_all("select * from shop.mv_monthly_revenue order by month", None, conn),
                "by_status": await db.fetch_all(
                    f"select status, count(*)::int as n from shop.orders group by status order by {STATUS_ORDER}",
                    None, conn),
                "top_products": await db.fetch_all(
                    """select product_id, sku, name, category, units_sold, revenue, avg_rating
                         from shop.mv_product_sales order by revenue desc limit 5""", None, conn),
                "by_category": await db.fetch_all(
                    """select category, sum(revenue)::numeric(14,2) as revenue from shop.mv_product_sales
                        group by category order by revenue desc""", None, conn),
                "low_stock": await db.fetch_all(
                    "select * from shop.v_low_stock order by stock_qty limit 8", None, conn),
                "recent": await db.fetch_all(
                    "select * from shop.v_order_summary order by order_date desc limit 8", None, conn),
                "analytics_as_of": await db.fetch_val(
                    "select min(refreshed_at) from shop.analytics_refresh", None, conn),
            }
    return await get_cache().get_or_load(NS_ADMIN, "dashboard", load, ttl=20, stale_ttl=120)


# --------------------------------------------------------------------- orders
@router.get("/orders")
async def orders(_: Session = Depends(current_admin), status: str = "", q: str = Query("", max_length=80),
                 page: int = Query(1, ge=1), page_size: int = Query(25, ge=1, le=100)):
    q = q.strip()
    async with db.transaction() as conn:
        rows = await db.fetch_all(
            """select *, count(*) over () as total_count from shop.v_order_summary
                where (%(status)s = '' or status::text = %(status)s)
                  and (%(q)s = '' or customer_name ilike %(like)s or email ilike %(like)s
                       or order_id::text = %(q)s)
                order by order_date desc limit %(limit)s offset %(offset)s""",
            {"status": status.upper(), "q": q, "like": f"%{q}%", "limit": page_size,
             "offset": (page - 1) * page_size}, conn)
        counts = {r["status"]: r["n"] for r in await db.fetch_all(
            "select status, count(*)::int as n from shop.orders group by status", None, conn)}
    total = rows[0]["total_count"] if rows else 0
    return {"items": rows, "total": total, "page": page, "page_size": page_size, "counts": counts}


@router.get("/orders/{order_id}")
async def order_detail(order_id: int, _: Session = Depends(current_admin)):
    async with db.transaction() as conn:
        order = await load_order(order_id, conn)
        if order is None:
            raise NotFound("Order not found.")
        order["notifications"] = await db.fetch_all(
            """select audience, recipient, template, subject, status, attempts, created_at, sent_at
                 from shop.notifications where ref_order_id = %s order by created_at""", (order_id,), conn)
    order["next_status"] = NEXT_STATUS[order["status"]]
    return order


@router.post("/orders/{order_id}/status")
async def update_status(order_id: int, body: StatusUpdateIn, sess: Session = Depends(current_admin)):
    async with db.transaction() as conn:
        await db.execute("select shop.sp_update_order_status(%s, %s, %s, %s, %s)",
                         (order_id, body.status, actor(sess), body.carrier, body.tracking_no), conn)
        product_ids = []
        if body.status == "CANCELLED":
            product_ids = [r["product_id"] for r in await db.fetch_all(
                "select product_id from shop.order_items where order_id = %s", (order_id,), conn)]
    await get_cache().invalidate(NS_ADMIN, *(ns_product(p) for p in product_ids))
    return {"order_id": order_id, "status": body.status}


# ------------------------------------------------------------------- products
@router.get("/products")
async def products(_: Session = Depends(current_admin)):
    async with db.transaction() as conn:
        rows = await db.fetch_all(
            """select p.product_id, p.sku, p.name, p.description, p.category_id, p.supplier_id, p.unit_price,
                      p.stock_qty, p.reorder_level, p.is_active, p.updated_at,
                      c.name as category, s.name as supplier, (p.stock_qty <= p.reorder_level) as is_low,
                      coalesce(ms.units_sold, 0) as units_sold
                 from shop.products p
                 join shop.categories c on c.category_id = p.category_id
                 left join shop.suppliers s on s.supplier_id = p.supplier_id
                 left join shop.mv_product_sales ms on ms.product_id = p.product_id
                order by p.sku""", None, conn)
        categories = await db.fetch_all(
            "select category_id, name, parent_id from shop.categories order by name", None, conn)
        suppliers = await db.fetch_all("select supplier_id, name from shop.suppliers order by name", None, conn)
    return {"items": rows, "categories": categories, "suppliers": suppliers}


@router.post("/products", status_code=201)
async def create_product(body: ProductIn, sess: Session = Depends(require_full_admin)):
    async with db.transaction() as conn:
        await db.execute("select set_config('app.actor', %s, true)", (actor(sess),), conn)
        pid = await db.fetch_val(
            """insert into shop.products (sku, name, description, category_id, supplier_id, unit_price,
                                          reorder_level, is_active, stock_qty)
               values (%s, %s, %s, %s, %s, %s, %s, %s, 0) returning product_id""",
            (body.sku, body.name, body.description, body.category_id, body.supplier_id, body.unit_price,
             body.reorder_level, body.is_active), conn)
        if body.opening_stock > 0:
            await db.execute("select shop.sp_restock_product(%s, %s, %s)",
                             (pid, body.opening_stock, actor(sess)), conn)
    await get_cache().invalidate(NS_CATALOG, NS_ADMIN)
    return {"product_id": pid}


@router.put("/products/{product_id}")
async def update_product(product_id: int, body: ProductIn, sess: Session = Depends(require_full_admin)):
    async with db.transaction() as conn:
        await db.execute("select set_config('app.actor', %s, true)", (actor(sess),), conn)
        n = await db.execute(
            """update shop.products set sku = %s, name = %s, description = %s, category_id = %s, supplier_id = %s,
                                        unit_price = %s, reorder_level = %s, is_active = %s
                where product_id = %s""",
            (body.sku, body.name, body.description, body.category_id, body.supplier_id, body.unit_price,
             body.reorder_level, body.is_active, product_id), conn)
    if n == 0:
        raise NotFound("Product not found.")
    await get_cache().invalidate(NS_CATALOG, NS_ADMIN, ns_product(product_id))
    return {"product_id": product_id}


@router.post("/products/{product_id}/restock")
async def restock(product_id: int, body: RestockIn, sess: Session = Depends(require_full_admin)):
    stock = await db.fetch_val("select shop.sp_restock_product(%s, %s, %s)", (product_id, body.qty, actor(sess)))
    await get_cache().invalidate(NS_CATALOG, NS_ADMIN, ns_product(product_id))
    return {"product_id": product_id, "stock_qty": stock}


@router.post("/products/{product_id}/adjust")
async def adjust(product_id: int, body: AdjustIn, sess: Session = Depends(require_full_admin)):
    stock = await db.fetch_val("select shop.sp_adjust_stock(%s, %s, %s, %s)",
                               (product_id, body.delta, body.note, actor(sess)))
    await get_cache().invalidate(NS_CATALOG, NS_ADMIN, ns_product(product_id))
    return {"product_id": product_id, "stock_qty": stock}


@router.get("/inventory")
async def inventory(_: Session = Depends(current_admin), product_id: int | None = None,
                    limit: int = Query(150, ge=1, le=500)):
    async with db.transaction() as conn:
        log = await db.fetch_all(
            """select l.log_id, l.product_id, l.change_qty, l.reason, l.ref_order_id, l.note, l.actor, l.created_at,
                      p.sku, p.name,
                      sum(l.change_qty) over (partition by l.product_id order by l.created_at, l.log_id)::int
                          as balance_after
                 from shop.inventory_log l join shop.products p on p.product_id = l.product_id
                where (%(pid)s::int is null or l.product_id = %(pid)s)
                order by l.created_at desc, l.log_id desc limit %(limit)s""",
            {"pid": product_id, "limit": limit}, conn)
        low = await db.fetch_all("select * from shop.v_low_stock order by stock_qty", None, conn)
    return {"log": log, "low_stock": low}


# ------------------------------------------------------------ customers/coupons
@router.get("/customers")
async def customers(_: Session = Depends(current_admin)):
    return await db.fetch_all("select * from shop.v_customer_stats order by lifetime_value desc")


@router.get("/coupons")
async def coupons(_: Session = Depends(current_admin)):
    return await db.fetch_all(
        """select cp.*, count(o.order_id)::int as times_used, coalesce(sum(o.discount), 0) as total_discount,
                  (cp.is_active and shop.biz_today() between cp.valid_from and cp.valid_to) as is_live
             from shop.coupons cp
             left join shop.orders o on o.coupon_code = cp.code and o.status <> 'CANCELLED'
            group by cp.code order by cp.valid_to desc""")


@router.post("/coupons", status_code=201)
async def create_coupon(body: CouponIn, sess: Session = Depends(require_full_admin)):
    async with db.transaction() as conn:
        await db.execute("select set_config('app.actor', %s, true)", (actor(sess),), conn)
        await db.execute(
            """insert into shop.coupons (code, description, discount_pct, min_order_amt, valid_from, valid_to)
               values (%s, %s, %s, %s, %s, %s)""",
            (body.code, body.description, body.discount_pct, body.min_order_amt, body.valid_from, body.valid_to),
            conn)
    await get_cache().invalidate(NS_COUPONS)
    return {"code": body.code}


@router.post("/coupons/{code}/toggle")
async def toggle_coupon(code: str, sess: Session = Depends(require_full_admin)):
    async with db.transaction() as conn:
        await db.execute("select set_config('app.actor', %s, true)", (actor(sess),), conn)
        active = await db.fetch_val(
            "update shop.coupons set is_active = not is_active where code = %s returning is_active", (code,), conn)
    if active is None:
        raise NotFound("Coupon not found.")
    await get_cache().invalidate(NS_COUPONS)
    return {"code": code, "is_active": active}


# -------------------------------------------------------------------- reports
REPORTS: dict[str, tuple[str, str]] = {
    "category_revenue": ("Revenue by category (GROUP BY + HAVING)", """
SELECT cat.name AS category,
       COUNT(DISTINCT o.order_id) AS orders,
       SUM(oi.quantity)           AS units,
       SUM(oi.line_total)         AS revenue
  FROM shop.order_items oi
  JOIN shop.orders     o   ON o.order_id      = oi.order_id AND o.status <> 'CANCELLED'
  JOIN shop.products   p   ON p.product_id    = oi.product_id
  JOIN shop.categories cat ON cat.category_id = p.category_id
 GROUP BY cat.name
HAVING SUM(oi.line_total) > 0
 ORDER BY revenue DESC"""),
    "rank_in_category": ("Product rank within category (window function)", """
SELECT category, name, units_sold, revenue,
       RANK() OVER (PARTITION BY category ORDER BY revenue DESC) AS rank_in_category
  FROM shop.v_product_sales
 ORDER BY category, rank_in_category"""),
    "mom_growth": ("Monthly revenue and growth (LAG, running total)", """
SELECT month, orders, revenue,
       SUM(revenue) OVER (ORDER BY month) AS cumulative_revenue,
       ROUND(100 * (revenue - LAG(revenue) OVER (ORDER BY month))
                 / LAG(revenue) OVER (ORDER BY month), 1) AS mom_growth_pct
  FROM shop.v_monthly_revenue
 ORDER BY month"""),
    "above_avg_customers": ("Customers with above-average order value (sub-query)", """
SELECT c.customer_id, c.first_name || ' ' || c.last_name AS customer,
       COUNT(*) AS orders, ROUND(AVG(o.total), 2) AS avg_order_value
  FROM shop.customers c
  JOIN shop.orders o ON o.customer_id = c.customer_id AND o.status <> 'CANCELLED'
 GROUP BY c.customer_id, c.first_name, c.last_name
HAVING AVG(o.total) > (SELECT AVG(total) FROM shop.orders WHERE status <> 'CANCELLED')
 ORDER BY avg_order_value DESC"""),
    "bought_together": ("Frequently bought together (self-join)", """
SELECT p1.name AS product_a, p2.name AS product_b, COUNT(*) AS times_together
  FROM shop.order_items a
  JOIN shop.order_items b ON a.order_id = b.order_id AND a.product_id < b.product_id
  JOIN shop.products p1 ON p1.product_id = a.product_id
  JOIN shop.products p2 ON p2.product_id = b.product_id
 GROUP BY p1.name, p2.name
 ORDER BY times_together DESC, product_a
 LIMIT 10"""),
    "category_tree": ("Category hierarchy (recursive CTE)", """
WITH RECURSIVE cat_tree AS (
    SELECT category_id, name, parent_id, name::text AS path, 0 AS depth
      FROM shop.categories WHERE parent_id IS NULL
    UNION ALL
    SELECT c.category_id, c.name, c.parent_id, t.path || ' > ' || c.name, t.depth + 1
      FROM shop.categories c JOIN cat_tree t ON c.parent_id = t.category_id
)
SELECT category_id, path, depth FROM cat_tree ORDER BY path"""),
    "carrier_sla": ("Average delivery time per carrier (CTE)", """
WITH delivered AS (
    SELECT s.carrier, EXTRACT(EPOCH FROM s.delivered_at - o.order_date) / 3600 AS hrs
      FROM shop.shipments s JOIN shop.orders o ON o.order_id = s.order_id
     WHERE s.delivered_at IS NOT NULL
)
SELECT carrier, COUNT(*) AS deliveries, ROUND(AVG(hrs) / 24, 1) AS avg_days
  FROM delivered GROUP BY carrier ORDER BY avg_days"""),
    "payment_mix": ("Payment method mix (window total)", """
SELECT method, COUNT(*) AS payments, SUM(amount) AS amount,
       ROUND(100 * SUM(amount) / SUM(SUM(amount)) OVER (), 1) AS pct_of_revenue
  FROM shop.payments WHERE status = 'SUCCESS'
 GROUP BY method ORDER BY amount DESC"""),
    "never_ordered": ("Products never ordered (NOT EXISTS)", """
SELECT p.product_id, p.sku, p.name, p.stock_qty
  FROM shop.products p
 WHERE NOT EXISTS (SELECT 1 FROM shop.order_items oi WHERE oi.product_id = p.product_id)"""),
    "state_sales": ("Sales by shipping state", """
SELECT a.state, COUNT(*) AS orders, SUM(o.total) AS revenue
  FROM shop.orders o JOIN shop.addresses a ON a.address_id = o.shipping_address_id
 WHERE o.status <> 'CANCELLED'
 GROUP BY a.state ORDER BY revenue DESC"""),
    "full_text_search": ("Full-text search ranking (tsvector + GIN)", """
SELECT product_id, name,
       ROUND(ts_rank(search, websearch_to_tsquery('english', 'wireless audio'))::numeric, 4) AS score
  FROM shop.products
 WHERE search @@ websearch_to_tsquery('english', 'wireless OR audio OR speaker')
 ORDER BY score DESC"""),
    "rfm_segments": ("Customer segments (view + aggregate)", """
SELECT segment, COUNT(*) AS customers, ROUND(AVG(lifetime_value), 2) AS avg_ltv,
       SUM(total_orders) AS orders
  FROM shop.v_customer_stats
 GROUP BY segment
 ORDER BY avg_ltv DESC"""),
}


@router.get("/reports")
async def list_reports(_: Session = Depends(current_admin)):
    return [{"key": k, "title": t} for k, (t, _sql) in REPORTS.items()]


@router.get("/reports/{key}")
async def run_report(key: str, _: Session = Depends(current_admin)):
    if key not in REPORTS:
        raise NotFound("Unknown report.")
    title, sql = REPORTS[key]

    async def load():
        rows = await db.fetch_all(sql)
        return {"key": key, "title": title, "sql": sql.strip(), "rows": rows,
                "columns": list(rows[0].keys()) if rows else []}
    return await get_cache().get_or_load(NS_ADMIN, f"report:{key}", load, ttl=60, stale_ttl=300)


# --------------------------------------------------------------------- system
@router.get("/system")
async def system(_: Session = Depends(current_admin)):
    async with db.transaction() as conn:
        notifications = await db.fetch_all(
            """select notification_id, audience, recipient, template, subject, status, attempts, last_error,
                      ref_order_id, created_at, sent_at
                 from shop.notifications order by created_at desc limit 25""", None, conn)
        analytics = await db.fetch_all("select * from shop.analytics_refresh order by view_name", None, conn)
        audit = await db.fetch_all(
            """select audit_id, table_name, row_pk, action, actor, old_data, new_data, changed_at
                 from shop.audit_log order by changed_at desc limit 25""", None, conn)
        db_info = await db.fetch_one(
            """select version() as version, current_user as db_user,
                      pg_size_pretty(pg_database_size(current_database())) as db_size,
                      (select count(*) from pg_stat_activity where datname = current_database())::int as connections""",
            None, conn)
    dead = {q: await queue.peek_dlq(q, 20) for q in queue.ALL_QUEUES}
    return {"queues": await queue.metrics(), "dead_letters": dead, "notifications": notifications,
            "analytics": analytics, "audit": audit, "cache": await get_cache().info(), "database": db_info}


@router.post("/system/jobs/run")
async def run_jobs(_: Session = Depends(require_full_admin)):
    from app.jobs.worker import run_once
    return await run_once(time_budget_s=15)


@router.post("/system/analytics/refresh")
async def refresh_analytics(_: Session = Depends(require_full_admin)):
    ms = await db.fetch_val("select shop.refresh_analytics()")
    await get_cache().invalidate(NS_ADMIN, NS_CATALOG)
    return {"duration_ms": ms}


@router.post("/system/dlq/{queue_name}/{msg_id}/replay")
async def replay(queue_name: str, msg_id: int, _: Session = Depends(require_full_admin)):
    if not await queue.replay_dead_letter(queue_name, msg_id):
        raise NotFound("Dead letter not found.")
    return {"replayed": msg_id}


@router.post("/system/cache/flush")
async def flush_cache(_: Session = Depends(require_full_admin)):
    await get_cache().invalidate(NS_CATALOG, NS_COUPONS, NS_ADMIN)
    return {"ok": True}
