-- =====================================================================
--  ShopSphere OMS  |  0001  Extensions and schema
--  Target: PostgreSQL 15+ (Supabase).  Applied by scripts/migrate.py.
-- =====================================================================

-- Supabase keeps extensions in their own schema; mirror that everywhere.
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;   -- fuzzy / ILIKE search
create extension if not exists pgmq;                             -- Postgres-native message queues

-- All application objects live in a private schema that is NOT exposed
-- through Supabase's auto-generated REST API (only "public" is).
create schema if not exists shop;
comment on schema shop is 'ShopSphere order management system';
