"""Async Postgres access with psycopg 3 and a small connection pool.

* Hand-written, parameterised SQL only (no ORM), as in the DDA report: the
  database design does the heavy lifting.
* Works through Supabase's transaction pooler (Supavisor): server-side
  prepared statements are disabled because pooled connections are shared.
* Serverless-safe: the pool is created lazily and re-created if the event
  loop changes between invocations; connections are health-checked on
  checkout because a frozen function may hold sockets the server has closed.
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator, Sequence
from contextlib import asynccontextmanager
from typing import Any

import psycopg
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

from app.config import get_settings

Params = Sequence[Any] | dict[str, Any] | None

_pool: AsyncConnectionPool | None = None
_pool_loop: asyncio.AbstractEventLoop | None = None
_pool_lock = asyncio.Lock()


async def get_pool() -> AsyncConnectionPool:
    global _pool, _pool_loop, _pool_lock
    loop = asyncio.get_running_loop()
    if _pool is not None and _pool_loop is loop:
        return _pool
    if _pool_loop is not loop:
        _pool_lock = asyncio.Lock()          # locks are bound to their loop too
    async with _pool_lock:
        if _pool is not None and _pool_loop is loop:
            return _pool
        s = get_settings()
        pool = AsyncConnectionPool(
            s.dsn,
            min_size=s.db_pool_min,
            max_size=s.db_pool_max,
            kwargs={
                "row_factory": dict_row,
                "prepare_threshold": None,        # required behind a transaction pooler
                "connect_timeout": s.db_connect_timeout,
                "application_name": "shopsphere-api",
            },
            check=AsyncConnectionPool.check_connection,
            max_idle=120,
            timeout=10,
            open=False,
            name="shopsphere",
        )
        await pool.open(wait=False)
        _pool, _pool_loop = pool, loop
        return pool


async def close_pool() -> None:
    global _pool
    if _pool is not None:
        await _pool.close()
        _pool = None


@asynccontextmanager
async def transaction() -> AsyncIterator[psycopg.AsyncConnection]:
    """One connection, one transaction: commits on success, rolls back on error."""
    pool = await get_pool()
    async with pool.connection() as conn, conn.transaction():
        yield conn


async def fetch_all(sql: str, params: Params = None, conn: psycopg.AsyncConnection | None = None) -> list[dict]:
    if conn is not None:
        cur = await conn.execute(sql, params)
        return await cur.fetchall()
    async with transaction() as c:
        cur = await c.execute(sql, params)
        return await cur.fetchall()


async def fetch_one(sql: str, params: Params = None, conn: psycopg.AsyncConnection | None = None) -> dict | None:
    rows = await fetch_all(sql, params, conn)
    return rows[0] if rows else None


async def fetch_val(sql: str, params: Params = None, conn: psycopg.AsyncConnection | None = None) -> Any:
    row = await fetch_one(sql, params, conn)
    return next(iter(row.values())) if row else None


async def execute(sql: str, params: Params = None, conn: psycopg.AsyncConnection | None = None) -> int:
    if conn is not None:
        cur = await conn.execute(sql, params)
        return cur.rowcount
    async with transaction() as c:
        cur = await c.execute(sql, params)
        return cur.rowcount
