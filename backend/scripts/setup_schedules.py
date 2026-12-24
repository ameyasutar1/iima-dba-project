"""Install the Supabase pg_cron schedules that keep the queues and analytics moving.

    uv run --env-file .env.production.local python -m scripts.setup_schedules \
        --base-url https://<your-app>.vercel.app

What it installs (idempotent: re-running updates the jobs in place):

  shopsphere-drain        * * * * *     pg_net POST -> /svc/api/internal/jobs/run
                                        (the worker drains every pgmq queue)
  shopsphere-carts        */30 * * * *  shop.enqueue_abandoned_cart_reminders()
  shopsphere-analytics    */10 * * * *  shop.refresh_analytics_if_stale('5 minutes')
  shopsphere-retention    15 3 * * *    purge archived queue messages > 30 days and
                                        pg_cron run history > 7 days

CRON_SECRET (the same value as in Vercel) is stored in Supabase Vault, so it
never appears in cron.job. `--remove` unschedules everything.
"""

from __future__ import annotations

import argparse
import os
import sys

import psycopg

from app.config import clean_dsn

JOBS_SQL = {
    "shopsphere-drain": ("* * * * *", """
        select net.http_post(
            url := (select decrypted_secret from vault.decrypted_secrets where name = 'shopsphere_jobs_url'),
            headers := jsonb_build_object(
                'Content-Type', 'application/json',
                'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets
                                                where name = 'shopsphere_cron_secret')),
            body := '{}'::jsonb,
            timeout_milliseconds := 55000
        )"""),
    "shopsphere-carts": ("*/30 * * * *", "select shop.enqueue_abandoned_cart_reminders()"),
    "shopsphere-analytics": ("*/10 * * * *", "select shop.refresh_analytics_if_stale('5 minutes')"),
    "shopsphere-retention": ("15 3 * * *", """
        do $$
        declare q text;
        begin
            for q in select queue_name from pgmq.list_queues() where queue_name like 'shop\\_%' loop
                execute format('delete from pgmq.%I where archived_at < now() - interval ''30 days''', 'a_' || q);
            end loop;
            delete from cron.job_run_details where end_time < now() - interval '7 days';
        end $$"""),
}


def owner_url() -> str:
    for name in ("MIGRATION_DATABASE_URL", "POSTGRES_URL_NON_POOLING"):
        if os.environ.get(name):
            return clean_dsn(os.environ[name])
    sys.exit("Set POSTGRES_URL_NON_POOLING (direct, non-pooled owner connection).")


def upsert_secret(conn: psycopg.Connection, name: str, value: str, description: str) -> None:
    row = conn.execute("select id from vault.secrets where name = %s", (name,)).fetchone()
    if row:
        conn.execute("select vault.update_secret(%s, %s, %s, %s)", (row[0], value, name, description))
    else:
        conn.execute("select vault.create_secret(%s, %s, %s)", (value, name, description))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base-url", help="Public production URL, e.g. https://shop.example.com")
    ap.add_argument("--remove", action="store_true", help="Unschedule all ShopSphere jobs")
    args = ap.parse_args()

    with psycopg.connect(owner_url(), autocommit=True) as conn:
        if args.remove:
            for name in JOBS_SQL:
                conn.execute("select cron.unschedule(jobid) from cron.job where jobname = %s", (name,))
            print("Removed ShopSphere schedules.")
            return

        base = (args.base_url or os.environ.get("PUBLIC_BASE_URL") or "").rstrip("/")
        secret = os.environ.get("CRON_SECRET")
        if not base.startswith("https://"):
            sys.exit("Pass --base-url https://... (the production domain, not a preview URL).")
        if not secret or len(secret) < 24:
            sys.exit("Set CRON_SECRET (>= 24 chars, same value as in Vercel) in the environment.")

        conn.execute("create extension if not exists pg_cron")
        conn.execute("create extension if not exists pg_net with schema extensions")
        upsert_secret(conn, "shopsphere_jobs_url", f"{base}/svc/api/internal/jobs/run?budget=25",
                      "ShopSphere queue-drain endpoint")
        upsert_secret(conn, "shopsphere_cron_secret", secret, "Bearer token for /internal/jobs/run")

        for name, (schedule, command) in JOBS_SQL.items():
            conn.execute("select cron.schedule(%s, %s, %s)", (name, schedule, command.strip()))
            print(f"  scheduled {name:<22} {schedule}")

    print("\nDone. Watch runs with:  select * from cron.job_run_details order by start_time desc limit 20;")
    print("HTTP results (pg_net):  select id, status_code, content from net._http_response order by id desc limit 5;")


if __name__ == "__main__":
    main()
