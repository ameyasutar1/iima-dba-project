-- =====================================================================
--  ShopSphere OMS  |  0005  Least-privilege access
--
--  * shop_app: the role the API should log in as in production. It may
--    read/write rows and call functions, but cannot change the schema,
--    disable triggers or touch other schemas. Created NOLOGIN here; run
--    scripts/create_app_role.py to give it a password and get its URL.
--  * Supabase's anon/authenticated roles (used by the public REST API and
--    the browser keys) get nothing in shop, and RLS is on everywhere as a
--    second line of defence (no policies = no rows for those roles).
-- =====================================================================

do $$
begin
    if not exists (select 1 from pg_roles where rolname = 'shop_app') then
        create role shop_app nologin;
    end if;
end $$;

alter role shop_app set search_path = shop, extensions, public;
alter role shop_app set statement_timeout = '8s';
alter role shop_app set idle_in_transaction_session_timeout = '15s';
alter role shop_app set lock_timeout = '5s';

grant usage on schema shop to shop_app;
grant select, insert, update, delete on all tables in schema shop to shop_app;
grant usage, select on all sequences in schema shop to shop_app;
grant execute on all functions in schema shop to shop_app;
alter default privileges in schema shop grant select, insert, update, delete on tables to shop_app;
alter default privileges in schema shop grant usage, select on sequences to shop_app;
alter default privileges in schema shop grant execute on functions to shop_app;

-- Ledgers are append-only for the application.
revoke update, delete on shop.order_status_history, shop.inventory_log, shop.audit_log from shop_app;

-- Queues: send / read / delete / archive messages (not create or drop queues).
grant usage on schema pgmq to shop_app;
grant select, insert, update, delete on all tables in schema pgmq to shop_app;
grant usage, select on all sequences in schema pgmq to shop_app;
grant execute on all functions in schema pgmq to shop_app;

-- Lock the schema away from Supabase's API roles (no-op where they don't exist).
do $$
declare
    r text;
begin
    foreach r in array array['anon', 'authenticated'] loop
        if exists (select 1 from pg_roles where rolname = r) then
            execute format('revoke all on schema shop from %I', r);
            execute format('revoke all on all tables in schema shop from %I', r);
            execute format('revoke all on all functions in schema shop from %I', r);
            execute format('revoke all on all sequences in schema shop from %I', r);
        end if;
    end loop;
end $$;
revoke all on schema shop from public;
revoke execute on all functions in schema shop from public;
alter default privileges in schema shop revoke execute on functions from public;

-- Row-level security on every table (the owner and shop_app bypass it via
-- grants + ownership semantics below; API roles see nothing).
do $$
declare
    t record;
begin
    for t in select tablename from pg_tables where schemaname = 'shop' loop
        execute format('alter table shop.%I enable row level security', t.tablename);
        execute format('drop policy if exists shop_app_all on shop.%I', t.tablename);
        execute format('create policy shop_app_all on shop.%I for all to shop_app using (true) with check (true)',
                       t.tablename);
    end loop;
end $$;
