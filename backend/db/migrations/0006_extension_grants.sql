-- 0006: shop_app needs pg_trgm (word_similarity) for typo-tolerant search.
-- The extension lives in schema `extensions`, which the role could not see.
-- USAGE is enough: pg_trgm's functions are executable by PUBLIC, and USAGE
-- does not allow creating objects in the schema.
grant usage on schema extensions to shop_app;
