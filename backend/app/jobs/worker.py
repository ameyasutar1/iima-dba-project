"""Queue worker.

Two ways to run the same loop:
  * `python -m app.jobs.worker` - a long-running process (local dev, Docker,
    or any container host). Polls with pgmq.read and runs scheduled tasks.
  * `run_once()` - drains queues within a time budget. Called by the cron
    endpoint (/svc/api/internal/jobs/run) that Supabase pg_cron + pg_net and
    Vercel Cron invoke in production, and by the admin "run now" button.

Retry policy: a failed message is hidden for an exponentially growing delay
(5s, 20s, 80s, ...). After MAX_ATTEMPTS it is moved to <queue>_dlq together
with the error, where an admin can inspect and replay it.
"""

from __future__ import annotations

import asyncio
import logging
import signal
import time
import traceback

from app import db, queue
from app.jobs.handlers import HANDLERS
from app.observability import configure_logging

log = logging.getLogger("shopsphere.worker")

BATCH = 10
VISIBILITY_TIMEOUT = 60
MAX_ATTEMPTS = 5
# Order matters: events first (they enqueue emails), then the emails they produced.
DRAIN_ORDER = (queue.ORDERS, queue.INVENTORY, queue.ENGAGEMENT, queue.EMAIL)


def backoff_seconds(attempt: int) -> int:
    return min(5 * 4 ** (attempt - 1), 3600)


async def process_batch(queue_name: str, stats: dict) -> int:
    async with db.transaction() as conn:
        messages = await queue.read(conn, queue_name, VISIBILITY_TIMEOUT, BATCH)
    for m in messages:
        kind = m.message.get("type", "?")
        handler = HANDLERS.get(kind)
        try:
            if handler is None:
                raise ValueError(f"no handler for event type {kind!r}")
            await handler(m.message)
            async with db.transaction() as conn:
                await queue.delete(conn, queue_name, m.msg_id)
            stats["processed"] += 1
            stats["by_type"][kind] = stats["by_type"].get(kind, 0) + 1
        except Exception as exc:
            stats["failed"] += 1
            error = f"{type(exc).__name__}: {exc}"
            log.warning("job failed (%s, attempt %s): %s", kind, m.read_ct, error, extra={"job": kind})
            async with db.transaction() as conn:
                if m.read_ct >= MAX_ATTEMPTS or handler is None:
                    await queue.send(conn, queue.dlq(queue_name), {
                        "original": m.message, "error": error, "attempts": m.read_ct,
                        "trace": traceback.format_exc(limit=5)[-2000:], "source_msg_id": m.msg_id})
                    await queue.delete(conn, queue_name, m.msg_id)
                    stats["dead_lettered"] += 1
                else:
                    await queue.set_vt(conn, queue_name, m.msg_id, backoff_seconds(m.read_ct))
    return len(messages)


async def run_scheduled_tasks() -> dict:
    """Periodic work (pg_cron runs the same SQL directly in production)."""
    async with db.transaction() as conn:
        carts = await db.fetch_val("select shop.enqueue_abandoned_cart_reminders()", None, conn)
    refreshed = await db.fetch_val("select shop.refresh_analytics_if_stale('5 minutes')")
    return {"abandoned_cart_events": carts, "analytics_refresh_ms": refreshed}


async def run_once(time_budget_s: float = 20.0, scheduled: bool = False) -> dict:
    start = time.monotonic()
    stats = {"processed": 0, "failed": 0, "dead_lettered": 0, "by_type": {}}
    if scheduled:
        stats["scheduled"] = await run_scheduled_tasks()
    while time.monotonic() - start < time_budget_s:
        got = 0
        for q in DRAIN_ORDER:
            got += await process_batch(q, stats)
        if got == 0:
            break
    if stats["by_type"].get("order.placed") or stats["by_type"].get("order.status_changed"):
        stats["analytics_refresh_ms"] = await db.fetch_val("select shop.refresh_analytics_if_stale('60 seconds')")
    stats["elapsed_ms"] = round((time.monotonic() - start) * 1000)
    return stats


async def run_forever(idle_sleep: float = 1.0, schedule_every: float = 300.0) -> None:
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, stop.set)
    log.info("worker started")
    last_schedule = 0.0
    while not stop.is_set():
        try:
            scheduled = time.monotonic() - last_schedule > schedule_every
            stats = await run_once(time_budget_s=30, scheduled=scheduled)
            if scheduled:
                last_schedule = time.monotonic()
            if stats["processed"] or stats["failed"]:
                log.info("batch %s", stats)
            else:
                await asyncio.wait_for(stop.wait(), timeout=idle_sleep)
        except TimeoutError:
            pass
        except Exception:
            log.exception("worker loop error; retrying in 5s")
            await asyncio.sleep(5)
    await db.close_pool()
    log.info("worker stopped")


if __name__ == "__main__":
    configure_logging()
    asyncio.run(run_forever())
