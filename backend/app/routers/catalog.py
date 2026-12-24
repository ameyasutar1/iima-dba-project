"""Public catalogue: categories, product search/browse, product pages, reviews.

Caching, outermost first:
  1. CDN: responses carry `Cache-Control: public, s-maxage=..., stale-while-revalidate=...`,
     so Vercel's edge serves repeat requests without invoking the function.
  2. Redis: cache-aside per query (namespace `catalog` / `product:<id>`).
  3. Postgres: popularity and ratings come from the mv_product_sales snapshot.
Stock shown here may lag by up to a minute; checkout re-checks it under a row lock.
"""

from __future__ import annotations

import hashlib
import re

from fastapi import APIRouter, Depends, Query, Response

from app import db
from app.cache import NS_CATALOG, NS_COUPONS, get_cache, ns_product
from app.deps import csrf_guard, current_customer, optional_customer
from app.errors import NotFound
from app.schemas import ReviewIn
from app.security import Session

router = APIRouter(prefix="/catalog", tags=["catalog"])

PUBLIC_CACHE = "public, max-age=0, s-maxage=60, stale-while-revalidate=300"
PUBLIC_CACHE_LONG = "public, max-age=0, s-maxage=300, stale-while-revalidate=3600"

SORTS = {     # allow-list: the only dynamic SQL fragment in the catalogue
    "popular": "units_sold desc, p.product_id",
    "price_asc": "p.unit_price asc, p.product_id",
    "price_desc": "p.unit_price desc, p.product_id",
    "rating": "avg_rating desc nulls last, n_reviews desc, p.product_id",
    "newest": "p.created_at desc, p.product_id desc",
    "relevance": "rank desc, units_sold desc, p.product_id",
}


def prefix_tsquery(q: str) -> str | None:
    """'wire aud' -> 'wire:* & aud:*' (prefix match on every word, like MySQL's word*)."""
    words = re.findall(r"[0-9A-Za-z]+", q)[:8]
    return " & ".join(f"{w.lower()}:*" for w in words) or None


def key_of(*parts) -> str:
    raw = "|".join(str(p) for p in parts)
    return raw if len(raw) < 120 else hashlib.sha1(raw.encode(), usedforsecurity=False).hexdigest()


@router.get("/categories")
async def categories(response: Response):
    """Category tree via a recursive CTE (report Q7), with active product counts."""
    async def load():
        return await db.fetch_all(
            """with recursive tree as (
                   select category_id, name, parent_id, description, name::text as path, 0 as depth
                     from shop.categories where parent_id is null
                   union all
                   select c.category_id, c.name, c.parent_id, c.description, t.path || ' > ' || c.name, t.depth + 1
                     from shop.categories c join tree t on c.parent_id = t.category_id)
               select t.*, (select count(*) from shop.products p
                             where p.category_id = t.category_id and p.is_active)::int as product_count
                 from tree t order by t.path""")
    response.headers["Cache-Control"] = PUBLIC_CACHE_LONG
    return await get_cache().get_or_load(NS_CATALOG, "categories", load, ttl=300, stale_ttl=3600)


@router.get("/products")
async def products(response: Response,
                   q: str = Query("", max_length=80),
                   category: int | None = Query(None, gt=0),
                   sort: str = Query("popular"),
                   min_price: float | None = Query(None, ge=0),
                   max_price: float | None = Query(None, ge=0),
                   in_stock: bool = False,
                   page: int = Query(1, ge=1, le=500),
                   page_size: int = Query(24, ge=1, le=60)):
    q = q.strip()
    tsq = prefix_tsquery(q) if q else None
    if sort not in SORTS or (sort == "relevance" and not tsq):
        sort = "relevance" if tsq else "popular"

    async def load():
        rows = await db.fetch_all(
            f"""with recursive tree as (
                    select category_id from shop.categories where category_id = %(cat)s
                    union all
                    select c.category_id from shop.categories c join tree t on c.parent_id = t.category_id)
                select p.product_id, p.sku, p.name, p.description, p.unit_price, p.stock_qty, p.reorder_level,
                       p.category_id, c.name as category,
                       s.avg_rating, coalesce(s.n_reviews, 0) as n_reviews,
                       coalesce(s.units_sold, 0) as units_sold,
                       case when %(tsq)s::text is null then 0
                            else ts_rank(p.search, to_tsquery('english', %(tsq)s))
                                 + extensions.word_similarity(%(q)s, p.name) end as rank,
                       count(*) over () as total_count
                  from shop.products p
                  join shop.categories c on c.category_id = p.category_id
                  left join shop.mv_product_sales s on s.product_id = p.product_id
                 where p.is_active
                   and (%(cat)s::int is null or p.category_id in (select category_id from tree))
                   and (%(tsq)s::text is null
                        or p.search @@ to_tsquery('english', %(tsq)s)
                        or p.name ilike %(like)s
                        or p.sku = %(sku)s
                        or extensions.word_similarity(%(q)s, p.name) >= 0.45)   -- typo tolerance
                   and (%(min)s::numeric is null or p.unit_price >= %(min)s)
                   and (%(max)s::numeric is null or p.unit_price <= %(max)s)
                   and (not %(in_stock)s or p.stock_qty > 0)
                 order by {SORTS[sort]}
                 limit %(limit)s offset %(offset)s""",
            {"cat": category, "tsq": tsq, "q": q, "like": f"%{q}%", "sku": q.upper(), "min": min_price,
             "max": max_price, "in_stock": in_stock, "limit": page_size, "offset": (page - 1) * page_size})
        total = rows[0]["total_count"] if rows else 0
        for r in rows:
            r.pop("total_count", None)
            r.pop("rank", None)
        return {"items": rows, "total": total, "page": page, "page_size": page_size,
                "pages": (total + page_size - 1) // page_size, "sort": sort}

    response.headers["Cache-Control"] = PUBLIC_CACHE
    key = key_of("list", q.lower(), category, sort, min_price, max_price, in_stock, page, page_size)
    return await get_cache().get_or_load(NS_CATALOG, key, load, ttl=60, stale_ttl=300)


@router.get("/suggest")
async def suggest(response: Response, q: str = Query(min_length=2, max_length=60)):
    """Type-ahead: trigram similarity (pg_trgm GIN index) so typos still match."""
    async def load():
        return await db.fetch_all(
            """select product_id, name, sku
                 from shop.products
                where is_active and (name ilike %(like)s or extensions.word_similarity(%(q)s, name) > 0.35)
                order by extensions.word_similarity(%(q)s, name) desc, name
                limit 8""",
            {"q": q, "like": f"%{q}%"})
    response.headers["Cache-Control"] = PUBLIC_CACHE_LONG
    return await get_cache().get_or_load(NS_CATALOG, key_of("suggest", q.lower()), load, ttl=300)


@router.get("/products/{product_id}")
async def product_detail(product_id: int, response: Response):
    async def load():
        async with db.transaction() as conn:
            p = await db.fetch_one(
                """select p.product_id, p.sku, p.name, p.description, p.unit_price, p.stock_qty,
                          p.reorder_level, p.is_active, p.category_id, c.name as category,
                          c.parent_id as parent_category_id, pc.name as parent_category,
                          s.name as supplier, shop.fn_product_avg_rating(p.product_id) as avg_rating,
                          (select count(*) from shop.reviews r where r.product_id = p.product_id)::int as n_reviews
                     from shop.products p
                     join shop.categories c on c.category_id = p.category_id
                     left join shop.categories pc on pc.category_id = c.parent_id
                     left join shop.suppliers s on s.supplier_id = p.supplier_id
                    where p.product_id = %s""", (product_id,), conn)
            if p is None:
                return None
            # Market basket (report Q9, scoped to this product): bought in the same orders
            p["bought_together"] = await db.fetch_all(
                """select p2.product_id, p2.name, p2.unit_price, c2.name as category, count(*)::int as times_together
                     from shop.order_items a
                     join shop.order_items b on b.order_id = a.order_id and b.product_id <> a.product_id
                     join shop.orders o on o.order_id = a.order_id and o.status <> 'CANCELLED'
                     join shop.products p2 on p2.product_id = b.product_id and p2.is_active
                     join shop.categories c2 on c2.category_id = p2.category_id
                    where a.product_id = %s
                    group by p2.product_id, p2.name, p2.unit_price, c2.name
                    order by times_together desc, p2.name limit 4""", (product_id,), conn)
            p["related"] = await db.fetch_all(
                """select p.product_id, p.name, p.unit_price, s.avg_rating, c.name as category
                     from shop.products p
                     join shop.categories c on c.category_id = p.category_id
                     left join shop.mv_product_sales s on s.product_id = p.product_id
                    where p.category_id = %s and p.product_id <> %s and p.is_active
                    order by coalesce(s.units_sold, 0) desc limit 4""", (p["category_id"], product_id), conn)
            return p

    product = await get_cache().get_or_load(ns_product(product_id), "detail", load, ttl=120, stale_ttl=600)
    if product is None or not product["is_active"]:
        raise NotFound("Product not found.")
    response.headers["Cache-Control"] = PUBLIC_CACHE
    return product


@router.get("/products/{product_id}/reviews")
async def product_reviews(product_id: int, response: Response):
    async def load():
        return await db.fetch_all(
            """select r.review_id, r.rating, r.comment, r.created_at,
                      c.first_name || ' ' || left(c.last_name, 1) || '.' as reviewer
                 from shop.reviews r join shop.customers c on c.customer_id = r.customer_id
                where r.product_id = %s order by r.created_at desc limit 100""", (product_id,))
    response.headers["Cache-Control"] = PUBLIC_CACHE
    return await get_cache().get_or_load(ns_product(product_id), "reviews", load, ttl=120, stale_ttl=600)


@router.get("/products/{product_id}/review-eligibility")
async def review_eligibility(product_id: int, sess: Session | None = Depends(optional_customer)):
    if sess is None:
        return {"can_review": False, "reason": "signed_out"}
    row = await db.fetch_one(
        """select exists(select 1 from shop.orders o join shop.order_items oi on oi.order_id = o.order_id
                          where o.customer_id = %(c)s and oi.product_id = %(p)s
                            and o.status = 'DELIVERED') as delivered,
                  exists(select 1 from shop.reviews where customer_id = %(c)s and product_id = %(p)s) as reviewed""",
        {"c": sess.sub, "p": product_id})
    reason = "already_reviewed" if row["reviewed"] else (None if row["delivered"] else "not_delivered")
    return {"can_review": reason is None, "reason": reason}


@router.post("/products/{product_id}/reviews", status_code=201, dependencies=[Depends(csrf_guard)])
async def add_review(product_id: int, body: ReviewIn, sess: Session = Depends(current_customer)):
    # trg_reviews_bi enforces "delivered to you"; uq_review enforces "only once"
    row = await db.fetch_one(
        """insert into shop.reviews (product_id, customer_id, rating, comment)
           values (%s, %s, %s, %s) returning review_id, created_at""",
        (product_id, sess.sub, body.rating, body.comment or None))
    await get_cache().invalidate(ns_product(product_id))
    return row


@router.get("/coupons")
async def active_coupons(response: Response):
    async def load():
        return await db.fetch_all(
            """select code, description, discount_pct, min_order_amt, valid_to
                 from shop.coupons
                where is_active and shop.biz_today() between valid_from and valid_to
                order by discount_pct""")
    response.headers["Cache-Control"] = PUBLIC_CACHE_LONG
    return await get_cache().get_or_load(NS_COUPONS, "active", load, ttl=300)
