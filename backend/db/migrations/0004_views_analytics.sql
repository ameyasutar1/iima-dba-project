-- =====================================================================
--  ShopSphere OMS  |  0004  Views (V1-V5) and materialized analytics
--
--  The live views are always exact. The admin dashboard and the catalogue's
--  popularity/rating figures read the MATERIALIZED copies instead: cheap to
--  query, refreshed by the queue worker after orders (debounced) and by a
--  scheduled job. Freshness is recorded in shop.analytics_refresh.
-- =====================================================================
set local search_path = shop, extensions, public;

-- V1. One row per order with customer, city, item count and payment status.
create or replace view shop.v_order_summary as
select o.order_id,
       o.order_date,
       o.status,
       o.customer_id,
       c.first_name || ' ' || c.last_name as customer_name,
       c.email,
       a.city,
       a.state,
       coalesce(li.item_count, 0)         as item_count,
       o.coupon_code,
       o.subtotal, o.discount, o.tax, o.shipping_fee, o.total,
       p.method                           as payment_method,
       p.status                           as payment_status
  from shop.orders o
  join shop.customers c on c.customer_id = o.customer_id
  join shop.addresses a on a.address_id  = o.shipping_address_id
  left join lateral (select sum(oi.quantity)::int as item_count
                       from shop.order_items oi where oi.order_id = o.order_id) li on true
  left join shop.payments p on p.order_id = o.order_id;

-- V2. Sales performance per product (cancelled orders excluded).
create or replace view shop.v_product_sales as
select p.product_id,
       p.sku,
       p.name,
       cat.name                                  as category,
       p.category_id,
       p.unit_price,
       p.stock_qty,
       coalesce(s.units_sold, 0)::int            as units_sold,
       coalesce(s.revenue, 0)::numeric(14,2)     as revenue,
       r.avg_rating,
       coalesce(r.n_reviews, 0)::int             as n_reviews
  from shop.products p
  join shop.categories cat on cat.category_id = p.category_id
  left join (select oi.product_id, sum(oi.quantity) as units_sold, sum(oi.line_total) as revenue
               from shop.order_items oi
               join shop.orders o on o.order_id = oi.order_id
              where o.status <> 'CANCELLED'
              group by oi.product_id) s on s.product_id = p.product_id
  left join (select product_id, round(avg(rating), 2)::numeric(3,2) as avg_rating, count(*) as n_reviews
               from shop.reviews group by product_id) r on r.product_id = p.product_id;

-- V3. Active products at or below their reorder level, with supplier contact.
create or replace view shop.v_low_stock as
select p.product_id, p.sku, p.name, p.stock_qty, p.reorder_level,
       s.name as supplier, s.contact_email as supplier_email
  from shop.products p
  left join shop.suppliers s on s.supplier_id = p.supplier_id
 where p.is_active
   and p.stock_qty <= p.reorder_level;

-- V4. Monthly revenue KPIs (months in store time, IST).
create or replace view shop.v_monthly_revenue as
select to_char(date_trunc('month', order_date at time zone 'Asia/Kolkata'), 'YYYY-MM') as month,
       count(*)::int                                  as orders,
       sum(total)::numeric(14,2)                      as revenue,
       round(avg(total), 2)::numeric(12,2)            as avg_order_value
  from shop.orders
 where status <> 'CANCELLED'
 group by 1;

-- V5. Customer stats and lifetime-value segment.
create or replace view shop.v_customer_stats as
select c.customer_id,
       c.first_name || ' ' || c.last_name             as customer_name,
       c.email,
       c.created_at                                   as member_since,
       count(o.order_id)::int                         as total_orders,
       coalesce(sum(o.total), 0)::numeric(14,2)       as lifetime_value,
       max(o.order_date)                              as last_order_date,
       case
         when coalesce(sum(o.total), 0) >= 50000 then 'Platinum'
         when coalesce(sum(o.total), 0) >= 20000 then 'Gold'
         when count(o.order_id) > 0              then 'Regular'
         else 'New'
       end                                            as segment
  from shop.customers c
  left join shop.orders o on o.customer_id = c.customer_id and o.status <> 'CANCELLED'
 group by c.customer_id, c.first_name, c.last_name, c.email, c.created_at;

-- ---------------------------------------------------------------------
-- Materialized copies (unique indexes allow REFRESH ... CONCURRENTLY,
-- which never blocks readers)
-- ---------------------------------------------------------------------
create materialized view shop.mv_product_sales as select * from shop.v_product_sales;
create unique index uq_mv_product_sales on shop.mv_product_sales(product_id);

create materialized view shop.mv_monthly_revenue as select * from shop.v_monthly_revenue;
create unique index uq_mv_monthly_revenue on shop.mv_monthly_revenue(month);

create materialized view shop.mv_customer_stats as select * from shop.v_customer_stats;
create unique index uq_mv_customer_stats on shop.mv_customer_stats(customer_id);

-- Refresh every analytics view and record how long it took.
-- SECURITY DEFINER: refreshing requires ownership, which shop_app does not have.
create or replace function shop.refresh_analytics()
returns integer language plpgsql security definer set search_path = '' as $$
declare
    v_view  text;
    v_start timestamptz;
    v_total integer := 0;
    v_ms    integer;
begin
    -- one refresher at a time; a concurrent caller simply skips
    if not pg_try_advisory_xact_lock(1002, 0) then
        return -1;
    end if;
    foreach v_view in array array['mv_product_sales', 'mv_monthly_revenue', 'mv_customer_stats'] loop
        v_start := clock_timestamp();
        execute format('refresh materialized view concurrently shop.%I', v_view);
        v_ms := (extract(epoch from clock_timestamp() - v_start) * 1000)::int;
        v_total := v_total + v_ms;
        insert into shop.analytics_refresh (view_name, refreshed_at, duration_ms)
        values (v_view, now(), v_ms)
        on conflict (view_name) do update
           set refreshed_at = excluded.refreshed_at, duration_ms = excluded.duration_ms;
    end loop;
    return v_total;
end $$;

-- Debounced variant used by the queue worker: refresh only if older than p_max_age.
create or replace function shop.refresh_analytics_if_stale(p_max_age interval default '60 seconds')
returns integer language plpgsql security definer set search_path = '' as $$
begin
    if exists (select 1 from shop.analytics_refresh
                where refreshed_at > now() - p_max_age) then
        return 0;
    end if;
    return shop.refresh_analytics();
end $$;
