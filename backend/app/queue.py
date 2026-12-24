"""Thin client over pgmq (Postgres message queues, Supabase Queues).

Why pgmq rather than an external broker: producers are database triggers, so
an event is enqueued in the *same transaction* as the change that caused it
(transactional outbox - no lost or phantom events), with no extra service to
run. Delivery is at-least-once with a visibility timeout: a consumer that
crashes simply lets the message reappear. Consumers are idempotent.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime
from typing import Any

import psycopg

from app import db

ORDERS = "shop_orders"
INVENTORY = "shop_inventory"
ENGAGEMENT = "shop_engagement"
EMAIL = "shop_email"
ALL_QUEUES = (ORDERS, INVENTORY, ENGAGEMENT, EMAIL)


def dlq(queue: str) -> str:
    return f"{queue}_dlq"


@dataclass
class Message:
    msg_id: int
    read_ct: int
    enqueued_at: datetime
    message: dict[str, Any]


async def send(conn: psycopg.AsyncConnection, queue: str, message: dict, delay_seconds: int = 0) -> int:
    return await db.fetch_val("select * from pgmq.send(%s, %s::jsonb, %s)",
                              (queue, json.dumps(message, default=str), delay_seconds), conn)


async def read(conn: psycopg.AsyncConnection, queue: str, vt_seconds: int, qty: int) -> list[Message]:
    rows = await db.fetch_all("select msg_id, read_ct, enqueued_at, message from pgmq.read(%s, %s, %s)",
                              (queue, vt_seconds, qty), conn)
    return [Message(r["msg_id"], r["read_ct"], r["enqueued_at"], r["message"]) for r in rows]


async def delete(conn: psycopg.AsyncConnection, queue: str, msg_id: int) -> None:
    await db.execute("select pgmq.delete(%s, %s::bigint)", (queue, msg_id), conn)


async def archive(conn: psycopg.AsyncConnection, queue: str, msg_id: int) -> None:
    await db.execute("select pgmq.archive(%s, %s::bigint)", (queue, msg_id), conn)


async def set_vt(conn: psycopg.AsyncConnection, queue: str, msg_id: int, vt_seconds: int) -> None:
    await db.execute("select pgmq.set_vt(%s, %s::bigint, %s)", (queue, msg_id, vt_seconds), conn)


async def metrics() -> list[dict]:
    return await db.fetch_all(
        """select queue_name, queue_length, newest_msg_age_sec, oldest_msg_age_sec, total_messages
             from pgmq.metrics_all()
            where queue_name like 'shop\\_%%'
            order by queue_name""")


async def peek_dlq(queue: str, limit: int = 50) -> list[dict]:
    """Read dead letters without consuming them (direct table read)."""
    name = dlq(queue)
    if queue not in ALL_QUEUES:
        return []
    return await db.fetch_all(
        f"select msg_id, read_ct, enqueued_at, message from pgmq.q_{name} order by msg_id desc limit %s",
        (limit,))


async def replay_dead_letter(queue: str, msg_id: int) -> bool:
    """Move one dead letter back to its source queue (after the bug is fixed)."""
    if queue not in ALL_QUEUES:
        return False
    async with db.transaction() as conn:
        row = await db.fetch_one(
            f"delete from pgmq.q_{dlq(queue)} where msg_id = %s returning message", (msg_id,), conn)
        if not row:
            return False
        original = row["message"].get("original", row["message"])
        await send(conn, queue, original)
        return True
