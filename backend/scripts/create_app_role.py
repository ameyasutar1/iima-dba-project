"""Give the least-privilege `shop_app` role a login so the API stops using `postgres`.

Migration 0005 creates `shop_app` as NOLOGIN with exactly the grants the API
needs (no DDL, no UPDATE/DELETE on the ledgers, statement/lock timeouts).
This script turns on LOGIN with a fresh random password and prints the pooled
DATABASE_URL to paste into Vercel. Run it once per environment, and again to
rotate the password.

    uv run --env-file .env.production.local python -m scripts.create_app_role

The password is printed once and stored nowhere else.
"""

from __future__ import annotations

import argparse
import os
import secrets
import sys
from urllib.parse import quote, urlsplit, urlunsplit

import psycopg
from psycopg import sql

from app.config import clean_dsn


def admin_url() -> str:
    for name in ("MIGRATION_DATABASE_URL", "POSTGRES_URL_NON_POOLING", "DATABASE_URL"):
        if os.environ.get(name):
            return clean_dsn(os.environ[name])
    sys.exit("Set POSTGRES_URL_NON_POOLING (or MIGRATION_DATABASE_URL) to an owner connection.")


def app_url(password: str) -> str:
    """Build the transaction-pooler URL for shop_app from POSTGRES_URL.

    Supabase's pooler (Supavisor) routes `<role>.<project_ref>` usernames, so
    the role keeps the project suffix that `postgres.<ref>` already carries.
    """
    pooled = os.environ.get("POSTGRES_URL")
    if not pooled:
        return f"postgresql://shop_app:{quote(password)}@<host>:6543/postgres"
    parts = urlsplit(clean_dsn(pooled))
    user = parts.username or "postgres"
    suffix = user.split(".", 1)[1] if "." in user else ""
    new_user = f"shop_app.{suffix}" if suffix else "shop_app"
    host = parts.hostname or ""
    netloc = f"{new_user}:{quote(password, safe='')}@{host}" + (f":{parts.port}" if parts.port else "")
    return urlunsplit((parts.scheme, netloc, parts.path, "sslmode=require", ""))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--disable", action="store_true", help="Turn LOGIN off again (revoke access)")
    args = ap.parse_args()

    with psycopg.connect(admin_url(), autocommit=True) as conn:
        exists = conn.execute("select 1 from pg_roles where rolname = 'shop_app'").fetchone()
        if not exists:
            sys.exit("Role shop_app does not exist yet - run `python -m scripts.migrate` first.")
        if args.disable:
            conn.execute("alter role shop_app nologin")
            print("shop_app can no longer log in.")
            return
        password = secrets.token_urlsafe(32)
        conn.execute(sql.SQL("alter role shop_app with login password {}").format(sql.Literal(password)))

    print("shop_app can now log in. Set this as DATABASE_URL in Vercel (Production and Preview):\n")
    print("  " + app_url(password) + "\n")
    print("Keep POSTGRES_URL_NON_POOLING for migrations only; it is the owner connection.")


if __name__ == "__main__":
    main()
