-- =====================================================================
--  ShopSphere OMS  |  0003  Queues, triggers, functions, procedures
--
--  Business rules live in the database (as in the DDA report), so they hold
--  for every client. Domain events are published to pgmq queues from inside
--  the same transaction (transactional outbox): an event exists if and only
--  if the change that caused it committed.
--
--  Errors raised for the user use SQLSTATE P0001 (raise_exception); the API
--  shows their message text as-is, like MySQL's SIGNAL ... MESSAGE_TEXT.
-- =====================================================================
set local search_path = shop, extensions, public;

-- ---------------------------------------------------------------------
-- Queues (+ a dead-letter queue for each)
-- ---------------------------------------------------------------------
select pgmq.create('shop_orders');        -- order.placed, order.status_changed
select pgmq.create('shop_inventory');     -- inventory.low_stock
select pgmq.create('shop_engagement');    -- cart.abandoned
select pgmq.create('shop_email');         -- email.send (one per notification row)
select pgmq.create('shop_orders_dlq');
select pgmq.create('shop_inventory_dlq');
select pgmq.create('shop_engagement_dlq');
select pgmq.create('shop_email_dlq');

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------

-- Who is making the change. The application sets app.actor per transaction
-- (set_config(..., true)), replacing MySQL's @app_user session variable.
create or replace function shop.current_actor(p_default text default 'system')
returns text language sql stable set search_path = '' as $$
    select coalesce(nullif(current_setting('app.actor', true), ''), p_default)
$$;

-- Business "today" for coupon validity and reporting (store runs on IST).
create or replace function shop.biz_today()
returns date language sql stable set search_path = '' as $$
    select (now() at time zone 'Asia/Kolkata')::date
$$;

-- Publish a domain event. Suppressed while seeding (app.suppress_events = on).
create or replace function shop.emit_event(p_queue text, p_type text, p_payload jsonb)
returns void language plpgsql set search_path = '' as $$
begin
    if current_setting('app.suppress_events', true) = 'on' then
        return;
    end if;
    perform pgmq.send(p_queue,
        jsonb_build_object('type', p_type, 'v', 1, 'occurred_at', now(), 'actor', shop.current_actor())
        || p_payload);
end $$;

create or replace function shop.trg_set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
    new.updated_at := now();
    return new;
end $$;

-- =====================================================================
--  TRIGGERS  (T1-T6 from the report, plus low-stock events and auditing)
-- =====================================================================

-- T1. Before an order line is inserted: lock the product row; it must be
--     active and have enough stock. FOR UPDATE prevents overselling.
create or replace function shop.trg_order_items_bi()
returns trigger language plpgsql set search_path = '' as $$
declare
    v_stock  integer;
    v_active boolean;
    v_name   text;
begin
    select stock_qty, is_active, name
      into v_stock, v_active, v_name
      from shop.products
     where product_id = new.product_id
       for update;

    if not found then
        raise exception 'Product % does not exist', new.product_id using errcode = 'P0001';
    end if;
    if not v_active then
        raise exception '"%" is no longer available for sale', v_name using errcode = 'P0001';
    end if;
    if v_stock < new.quantity then
        raise exception 'Insufficient stock for "%" (available: %)', v_name, v_stock
              using errcode = 'P0001';
    end if;
    return new;
end $$;

create trigger trg_order_items_bi before insert on shop.order_items
    for each row execute function shop.trg_order_items_bi();

-- T2. After an order line is inserted: decrement stock and write the ledger.
create or replace function shop.trg_order_items_ai()
returns trigger language plpgsql set search_path = '' as $$
begin
    update shop.products
       set stock_qty = stock_qty - new.quantity
     where product_id = new.product_id;

    insert into shop.inventory_log (product_id, change_qty, reason, ref_order_id, actor)
    values (new.product_id, -new.quantity, 'SALE', new.order_id, shop.current_actor('customer'));
    return null;
end $$;

create trigger trg_order_items_ai after insert on shop.order_items
    for each row execute function shop.trg_order_items_ai();

-- T3. After an order is created: record the initial status and publish
--     order.placed. (Consumers read the order after commit, when its lines exist.)
create or replace function shop.trg_orders_ai()
returns trigger language plpgsql set search_path = '' as $$
begin
    insert into shop.order_status_history (order_id, old_status, new_status, changed_by, changed_at)
    values (new.order_id, null, new.status, shop.current_actor('customer'), new.order_date);

    perform shop.emit_event('shop_orders', 'order.placed',
        jsonb_build_object('order_id', new.order_id, 'customer_id', new.customer_id,
                           'status', new.status, 'total', new.total));
    return null;
end $$;

create trigger trg_orders_ai after insert on shop.orders
    for each row execute function shop.trg_orders_ai();

-- T4. Before an order changes: enforce the life-cycle state machine
--       PENDING   -> CONFIRMED | CANCELLED
--       CONFIRMED -> SHIPPED   | CANCELLED
--       SHIPPED   -> DELIVERED
--       DELIVERED, CANCELLED are terminal
--     and keep invoice amounts immutable (they are legal records).
create or replace function shop.trg_orders_bu()
returns trigger language plpgsql set search_path = '' as $$
begin
    if new.status <> old.status then
        if not (
              (old.status = 'PENDING'   and new.status in ('CONFIRMED','CANCELLED'))
           or (old.status = 'CONFIRMED' and new.status in ('SHIPPED','CANCELLED'))
           or (old.status = 'SHIPPED'   and new.status = 'DELIVERED')
        ) then
            raise exception 'Illegal status transition % -> %', old.status, new.status
                  using errcode = 'P0001';
        end if;
    end if;

    if (new.subtotal, new.discount, new.tax, new.shipping_fee, new.total, new.customer_id)
       is distinct from
       (old.subtotal, old.discount, old.tax, old.shipping_fee, old.total, old.customer_id)
       and coalesce(current_setting('app.allow_amount_edit', true), '') <> 'on' then
        raise exception 'Order amounts and owner are frozen at checkout' using errcode = 'P0001';
    end if;

    new.updated_at := now();
    return new;
end $$;

create trigger trg_orders_bu before update on shop.orders
    for each row execute function shop.trg_orders_bu();

-- T5. After an order's status changes: audit it; on cancellation put the
--     items back on the shelf with CANCELLATION ledger rows; publish the event.
create or replace function shop.trg_orders_au()
returns trigger language plpgsql set search_path = '' as $$
begin
    if new.status is distinct from old.status then
        insert into shop.order_status_history (order_id, old_status, new_status, changed_by)
        values (new.order_id, old.status, new.status, shop.current_actor('system'));

        if new.status = 'CANCELLED' then
            update shop.products p
               set stock_qty = p.stock_qty + oi.quantity
              from shop.order_items oi
             where oi.order_id = new.order_id
               and oi.product_id = p.product_id;

            insert into shop.inventory_log (product_id, change_qty, reason, ref_order_id, actor)
            select product_id, quantity, 'CANCELLATION', new.order_id, shop.current_actor('system')
              from shop.order_items
             where order_id = new.order_id;
        end if;

        perform shop.emit_event('shop_orders', 'order.status_changed',
            jsonb_build_object('order_id', new.order_id, 'customer_id', new.customer_id,
                               'old_status', old.status, 'new_status', new.status));
    end if;
    return null;
end $$;

create trigger trg_orders_au after update on shop.orders
    for each row execute function shop.trg_orders_au();

-- T6. Only customers who received the product may review it.
create or replace function shop.trg_reviews_bi()
returns trigger language plpgsql set search_path = '' as $$
begin
    if not exists (
        select 1
          from shop.orders o
          join shop.order_items oi on oi.order_id = o.order_id
         where o.customer_id = new.customer_id
           and oi.product_id = new.product_id
           and o.status = 'DELIVERED'
    ) then
        raise exception 'You can only review products from your delivered orders'
              using errcode = 'P0001';
    end if;
    return new;
end $$;

create trigger trg_reviews_bi before insert on shop.reviews
    for each row execute function shop.trg_reviews_bi();

-- T7. Stock crossing the reorder level (downwards) publishes inventory.low_stock.
create or replace function shop.trg_products_stock_au()
returns trigger language plpgsql set search_path = '' as $$
begin
    if new.is_active
       and old.stock_qty > new.reorder_level
       and new.stock_qty <= new.reorder_level then
        perform shop.emit_event('shop_inventory', 'inventory.low_stock',
            jsonb_build_object('product_id', new.product_id, 'sku', new.sku,
                               'stock_qty', new.stock_qty, 'reorder_level', new.reorder_level));
    end if;
    return null;
end $$;

create trigger trg_products_stock_au after update of stock_qty on shop.products
    for each row execute function shop.trg_products_stock_au();

create trigger trg_products_updated_at before update on shop.products
    for each row execute function shop.trg_set_updated_at();

-- T8. Generic audit of back-office tables. Stock-only changes are skipped:
--     those are already recorded, with their reason, in inventory_log.
create or replace function shop.trg_audit()
returns trigger language plpgsql set search_path = '' as $$
declare
    v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) - 'search' end;
    v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) - 'search' end;
begin
    if tg_op = 'UPDATE'
       and (v_old - 'stock_qty' - 'updated_at') = (v_new - 'stock_qty' - 'updated_at') then
        return null;
    end if;
    insert into shop.audit_log (table_name, row_pk, action, actor, old_data, new_data)
    values (tg_table_name, coalesce(v_new, v_old) ->> tg_argv[0], tg_op,
            shop.current_actor('system'), v_old, v_new);
    return null;
end $$;

create trigger trg_audit_products   after insert or update or delete on shop.products
    for each row execute function shop.trg_audit('product_id');
create trigger trg_audit_coupons    after insert or update or delete on shop.coupons
    for each row execute function shop.trg_audit('code');
create trigger trg_audit_categories after insert or update or delete on shop.categories
    for each row execute function shop.trg_audit('category_id');
create trigger trg_audit_suppliers  after insert or update or delete on shop.suppliers
    for each row execute function shop.trg_audit('supplier_id');

-- =====================================================================
--  FUNCTIONS
-- =====================================================================

-- F1. Total amount a customer has spent (excluding cancelled orders).
create or replace function shop.fn_customer_lifetime_value(p_customer_id integer)
returns numeric(12,2) language sql stable set search_path = '' as $$
    select coalesce(sum(total), 0)::numeric(12,2)
      from shop.orders
     where customer_id = p_customer_id
       and status <> 'CANCELLED'
$$;

-- F2. Average rating for a product (NULL if no reviews).
create or replace function shop.fn_product_avg_rating(p_product_id integer)
returns numeric(3,2) language sql stable set search_path = '' as $$
    select round(avg(rating), 2)::numeric(3,2)
      from shop.reviews
     where product_id = p_product_id
$$;

-- F3. Price the customer's cart: the single source of truth for pricing,
--     used by the live checkout preview AND by sp_place_order.
--     Coupon -> 18% GST on the discounted amount -> Rs 49 shipping below Rs 999.
create or replace function shop.fn_quote_cart(p_customer_id integer, p_coupon text default null)
returns table (item_count integer, units integer, subtotal numeric(12,2), coupon_code varchar(20),
               discount_pct numeric(5,2), discount numeric(12,2), tax numeric(12,2),
               shipping_fee numeric(10,2), total numeric(12,2))
language plpgsql stable set search_path = '' as $$
declare
    v_coupon text := nullif(upper(trim(p_coupon)), '');
    v_min    numeric(10,2);
    v_net    numeric(12,2);
begin
    select count(*)::int, coalesce(sum(c.quantity), 0)::int,
           coalesce(sum(c.quantity * p.unit_price), 0)
      into item_count, units, subtotal
      from shop.cart_items c
      join shop.products p on p.product_id = c.product_id
     where c.customer_id = p_customer_id;

    if item_count = 0 then
        raise exception 'Your cart is empty' using errcode = 'P0001';
    end if;

    discount := 0;
    if v_coupon is not null then
        select cp.code, cp.discount_pct, cp.min_order_amt
          into coupon_code, discount_pct, v_min
          from shop.coupons cp
         where cp.code = v_coupon
           and cp.is_active
           and shop.biz_today() between cp.valid_from and cp.valid_to;

        if coupon_code is null then
            raise exception 'Coupon is invalid or expired' using errcode = 'P0001';
        end if;
        if subtotal < v_min then
            raise exception 'Coupon requires a minimum order of Rs %', v_min using errcode = 'P0001';
        end if;
        discount := round(subtotal * discount_pct / 100, 2);
    end if;

    v_net        := subtotal - discount;
    tax          := round(v_net * 0.18, 2);
    shipping_fee := case when v_net >= 999 then 0 else 49 end;
    total        := v_net + tax + shipping_fee;
    return next;
end $$;

-- =====================================================================
--  PROCEDURES  (Postgres functions: they run atomically inside the caller's
--  transaction, so any raised error rolls the whole unit back.)
-- =====================================================================

-- P0. Registration: customer + default address in one round trip.
create or replace function shop.sp_register_customer(
    p_first text, p_last text, p_email text, p_phone text, p_password_hash text,
    p_line1 text, p_line2 text, p_city text, p_state text, p_postal text)
returns integer language plpgsql set search_path = '' as $$
declare
    v_id integer;
begin
    insert into shop.customers (first_name, last_name, email, phone, password_hash)
    values (trim(p_first), trim(p_last), lower(trim(p_email)), nullif(trim(p_phone), ''), p_password_hash)
    returning customer_id into v_id;

    insert into shop.addresses (customer_id, label, line1, line2, city, state, postal_code, is_default)
    values (v_id, 'Home', trim(p_line1), nullif(trim(p_line2), ''), trim(p_city), trim(p_state),
            trim(p_postal), true);
    return v_id;
end $$;

-- P1. Checkout: turn the cart into an order atomically.
--     * per-customer advisory lock: double-submits are serialised
--     * idempotency key: a retried request returns the original order
--     * product rows are locked in product_id order before pricing, so two
--       concurrent checkouts can never deadlock and never oversell
create or replace function shop.sp_place_order(
    p_customer_id     integer,
    p_address_id      integer,
    p_coupon          text,
    p_method          text,
    p_idempotency_key uuid default null)
returns integer language plpgsql set search_path = '' as $$
declare
    v_order_id integer;
    v_method   shop.payment_method;
    v_q        record;
begin
    perform pg_advisory_xact_lock(1001, p_customer_id);

    if p_idempotency_key is not null then
        select order_id into v_order_id
          from shop.orders
         where customer_id = p_customer_id and idempotency_key = p_idempotency_key;
        if found then
            return v_order_id;
        end if;
    end if;

    if not exists (select 1 from shop.addresses
                    where address_id = p_address_id and customer_id = p_customer_id) then
        raise exception 'Invalid shipping address' using errcode = 'P0001';
    end if;

    if upper(coalesce(p_method, '')) not in ('CARD','UPI','NETBANKING','COD') then
        raise exception 'Invalid payment method' using errcode = 'P0001';
    end if;
    v_method := upper(p_method)::shop.payment_method;

    perform 1
       from shop.products p
      where p.product_id in (select c.product_id from shop.cart_items c
                              where c.customer_id = p_customer_id)
      order by p.product_id
        for update;

    select * into v_q from shop.fn_quote_cart(p_customer_id, p_coupon);

    perform set_config('app.actor', shop.current_actor('customer'), true);

    insert into shop.orders (customer_id, shipping_address_id, status, coupon_code,
                             subtotal, discount, tax, shipping_fee, total, idempotency_key)
    values (p_customer_id, p_address_id,
            case when v_method = 'COD' then 'PENDING' else 'CONFIRMED' end::shop.order_status,
            v_q.coupon_code, v_q.subtotal, v_q.discount, v_q.tax, v_q.shipping_fee, v_q.total,
            p_idempotency_key)
    returning order_id into v_order_id;

    -- Triggers T1/T2 validate stock and decrement it for every line.
    insert into shop.order_items (order_id, product_id, quantity, unit_price)
    select v_order_id, c.product_id, c.quantity, p.unit_price
      from shop.cart_items c
      join shop.products p on p.product_id = c.product_id
     where c.customer_id = p_customer_id
     order by c.product_id;

    insert into shop.payments (order_id, method, amount, status, txn_ref, paid_at)
    values (v_order_id, v_method, v_q.total,
            case when v_method = 'COD' then 'PENDING' else 'SUCCESS' end::shop.payment_status,
            case when v_method = 'COD' then null else 'TXN' || lpad(v_order_id::text, 8, '0') end,
            case when v_method = 'COD' then null else now() end);

    delete from shop.cart_items where customer_id = p_customer_id;
    return v_order_id;
end $$;

-- P2. Move an order through its life-cycle (admin, and customer cancel).
create or replace function shop.sp_update_order_status(
    p_order_id   integer,
    p_new_status text,
    p_actor      text,
    p_carrier    text default null,
    p_tracking   text default null)
returns void language plpgsql set search_path = '' as $$
declare
    v_old shop.order_status;
    v_new shop.order_status;
begin
    perform set_config('app.actor', coalesce(nullif(p_actor, ''), 'system'), true);

    select status into v_old from shop.orders where order_id = p_order_id for update;
    if not found then
        raise exception 'Order not found' using errcode = 'P0001';
    end if;

    if upper(coalesce(p_new_status, '')) not in ('PENDING','CONFIRMED','SHIPPED','DELIVERED','CANCELLED') then
        raise exception 'Invalid order status "%"', p_new_status using errcode = 'P0001';
    end if;
    v_new := upper(p_new_status)::shop.order_status;

    if v_new = v_old then
        raise exception 'Order is already %', v_old using errcode = 'P0001';
    end if;

    update shop.orders set status = v_new where order_id = p_order_id;   -- T4/T5 fire

    if v_new = 'SHIPPED' then
        insert into shop.shipments (order_id, carrier, tracking_no)
        values (p_order_id,
                coalesce(nullif(trim(p_carrier), ''), 'BlueDart'),
                coalesce(nullif(trim(p_tracking), ''), 'TRK' || lpad(p_order_id::text, 9, '0')));
    elsif v_new = 'DELIVERED' then
        update shop.shipments set delivered_at = now() where order_id = p_order_id;
        update shop.payments                                  -- cash on delivery collected
           set status  = 'SUCCESS',
               paid_at = now(),
               txn_ref = coalesce(txn_ref, 'COD' || lpad(p_order_id::text, 8, '0'))
         where order_id = p_order_id and status = 'PENDING';
    elsif v_new = 'CANCELLED' then
        update shop.payments
           set status = case when status = 'SUCCESS' then 'REFUNDED' else 'FAILED' end::shop.payment_status
         where order_id = p_order_id;
    end if;
end $$;

-- P3. Restock a product and log the movement atomically. Returns new stock.
create or replace function shop.sp_restock_product(p_product_id integer, p_qty integer,
                                                   p_actor text default 'admin')
returns integer language plpgsql set search_path = '' as $$
declare
    v_stock integer;
begin
    if p_qty is null or p_qty <= 0 then
        raise exception 'Restock quantity must be positive' using errcode = 'P0001';
    end if;
    if p_qty > 100000 then
        raise exception 'Restock quantity is unreasonably large' using errcode = 'P0001';
    end if;
    perform set_config('app.actor', coalesce(nullif(p_actor, ''), 'admin'), true);

    update shop.products set stock_qty = stock_qty + p_qty
     where product_id = p_product_id
    returning stock_qty into v_stock;
    if not found then
        raise exception 'Product not found' using errcode = 'P0001';
    end if;

    insert into shop.inventory_log (product_id, change_qty, reason, actor)
    values (p_product_id, p_qty, 'RESTOCK', shop.current_actor('admin'));
    return v_stock;
end $$;

-- P4. Manual stock adjustment (damage, shrinkage, stock-take corrections).
create or replace function shop.sp_adjust_stock(p_product_id integer, p_delta integer,
                                                p_note text, p_actor text default 'admin')
returns integer language plpgsql set search_path = '' as $$
declare
    v_stock integer;
begin
    if p_delta is null or p_delta = 0 then
        raise exception 'Adjustment must be a non-zero quantity' using errcode = 'P0001';
    end if;
    if nullif(trim(p_note), '') is null then
        raise exception 'A reason is required for stock adjustments' using errcode = 'P0001';
    end if;
    perform set_config('app.actor', coalesce(nullif(p_actor, ''), 'admin'), true);

    select stock_qty into v_stock from shop.products where product_id = p_product_id for update;
    if not found then
        raise exception 'Product not found' using errcode = 'P0001';
    end if;
    if v_stock + p_delta < 0 then
        raise exception 'Adjustment would make stock negative (current stock: %)', v_stock
              using errcode = 'P0001';
    end if;

    update shop.products set stock_qty = stock_qty + p_delta
     where product_id = p_product_id
    returning stock_qty into v_stock;

    insert into shop.inventory_log (product_id, change_qty, reason, note, actor)
    values (p_product_id, p_delta, 'ADJUSTMENT', left(trim(p_note), 200), shop.current_actor('admin'));
    return v_stock;
end $$;

-- P5. Scheduled job: publish cart.abandoned for carts idle longer than p_idle.
--     At most one reminder per customer per 3 days. Returns events published.
create or replace function shop.enqueue_abandoned_cart_reminders(p_idle interval default '24 hours')
returns integer language plpgsql set search_path = '' as $$
declare
    r   record;
    n   integer := 0;
begin
    for r in
        select c.customer_id, count(*) as lines, max(c.added_at) as last_added
          from shop.cart_items c
         group by c.customer_id
        having max(c.added_at) < now() - p_idle
           and not exists (select 1 from shop.notifications nt
                            where nt.customer_id = c.customer_id
                              and nt.template = 'cart_abandoned'
                              and nt.created_at > now() - interval '3 days')
    loop
        perform shop.emit_event('shop_engagement', 'cart.abandoned',
            jsonb_build_object('customer_id', r.customer_id, 'lines', r.lines,
                               'last_added', r.last_added));
        n := n + 1;
    end loop;
    return n;
end $$;
