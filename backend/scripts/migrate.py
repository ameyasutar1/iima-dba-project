"""Apply SQL migrations (and optionally the seed) to the database.

    uv run python -m scripts.migrate            # apply pending migrations
    uv run python -m scripts.migrate --seed     # ... then load sample data if the DB is empty
    uv run python -m scripts.migrate --status   # list applied / pending migrations

Uses a direct (session) connection, never the transaction pooler:
MIGRATION_DATABASE_URL, else POSTGRES_URL_NON_POOLING, else DATABASE_URL.

Each file runs in its own transaction and is recorded with a checksum in
shop.schema_migrations; editing an applied file is reported as drift. A
Postgres advisory lock stops two deploys migrating at the same time.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import sys
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parent.parent
MIGRATIONS = ROOT / "db" / "migrations"
SEED = ROOT / "db" / "seed.sql"
LOCK_ID = 727_001


def database_url() -> str:
    for key in ("MIGRATION_DATABASE_URL", "POSTGRES_URL_NON_POOLING", "DATABASE_URL"):
        if os.environ.get(key):
            return clean_url(os.environ[key])
    sys.exit("Set MIGRATION_DATABASE_URL, POSTGRES_URL_NON_POOLING or DATABASE_URL")


def clean_url(url: str) -> str:
    """Drop query parameters libpq does not understand (Supabase adds `supa=`, `pgbouncer=`)."""
    if "?" not in url:
        return url
    base, query = url.split("?", 1)
    keep = [p for p in query.split("&") if p.split("=", 1)[0] in {"sslmode", "connect_timeout", "options"}]
    return base + ("?" + "&".join(keep) if keep else "")


def checksum(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def ensure_table(conn: psycopg.Connection) -> None:
    conn.execute("create schema if not exists shop")
    conn.execute(
        """create table if not exists shop.schema_migrations (
               version    text primary key,
               checksum   text not null,
               applied_at timestamptz not null default now())"""
    )
    conn.commit()


def applied(conn: psycopg.Connection) -> dict[str, str]:
    return dict(conn.execute("select version, checksum from shop.schema_migrations").fetchall())


def migrate(url: str, seed: bool, status_only: bool) -> None:
    files = sorted(MIGRATIONS.glob("*.sql"))
    with psycopg.connect(url, autocommit=False, connect_timeout=15) as conn:
        conn.execute("select pg_advisory_lock(%s)", (LOCK_ID,))
        try:
            if status_only:
                # Read-only: never create anything just to report status.
                exists = conn.execute("select to_regclass('shop.schema_migrations') is not null").fetchone()[0]
                done = applied(conn) if exists else {}
            else:
                ensure_table(conn)
                done = applied(conn)
            for f in files:
                text = f.read_text()
                version, digest = f.stem, checksum(text)
                if version in done:
                    state = "applied" if done[version] == digest else "DRIFT (file changed after apply)"
                    print(f"  {version:<32} {state}")
                    continue
                if status_only:
                    print(f"  {version:<32} pending")
                    continue
                print(f"  {version:<32} applying ...", end=" ", flush=True)
                try:
                    conn.execute(text)
                    conn.execute(
                        "insert into shop.schema_migrations (version, checksum) values (%s, %s)",
                        (version, digest),
                    )
                    conn.commit()
                except Exception:
                    conn.rollback()
                    print("FAILED")
                    raise
                print("ok")

            if seed and not status_only:
                empty = conn.execute("select not exists (select 1 from shop.customers)").fetchone()[0]
                if not empty:
                    print("  seed                             skipped (database already has data)")
                else:
                    print("  seed                             loading ...", end=" ", flush=True)
                    conn.execute(SEED.read_text())
                    conn.commit()
                    print("ok")
        finally:
            conn.execute("select pg_advisory_unlock(%s)", (LOCK_ID,))
            conn.commit()


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--seed", action="store_true", help="load sample data if the database is empty")
    ap.add_argument("--status", action="store_true", help="show migration status only")
    args = ap.parse_args()
    url = database_url()
    host = url.split("@")[-1].split("/")[0]
    print(f"Database: {host}")
    migrate(url, seed=args.seed, status_only=args.status)


if __name__ == "__main__":
    main()
