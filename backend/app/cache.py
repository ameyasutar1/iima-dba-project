"""Application cache (Redis, with an in-process fallback).

Pattern: cache-aside with
  * namespace versioning for invalidation: keys embed a per-namespace version
    number; bumping it (one INCR) orphans every key in the namespace at once,
    with no SCAN/KEYS. Orphans expire through their TTL.
  * stale-while-revalidate: each entry has a soft TTL. After it, exactly one
    caller (it wins a short SET NX lock) recomputes while concurrent callers
    keep serving the stale copy, so a hot key never stampedes the database.
  * single-flight on misses: within one process, concurrent misses for the
    same key share one database query.

Backends: Redis / Upstash when REDIS_URL or KV_URL is set; otherwise a
bounded in-memory LRU (per process - fine for development and as a graceful
degradation if Redis is down: every Redis failure falls back to the loader).
"""

from __future__ import annotations

import asyncio
import contextvars
import json
import logging
import time
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from typing import Any

from fastapi.encoders import jsonable_encoder

from app.config import get_settings

log = logging.getLogger("shopsphere.cache")

# Per-request holder read by the HTTP middleware to emit an `X-Cache` header. A mutable
# dict (not a plain value) because the endpoint runs in a child task of the middleware.
cache_status: contextvars.ContextVar[dict | None] = contextvars.ContextVar("cache_status", default=None)


def _mark(status: str) -> None:
    holder = cache_status.get()
    if holder is not None:
        holder["status"] = status

PREFIX = "ss:"
VERSION_MEMO_SECONDS = 1.0     # namespace versions are memoised briefly per process


class MemoryBackend:
    name = "memory"

    def __init__(self, max_items: int = 5000):
        self._data: OrderedDict[str, tuple[float | None, Any]] = OrderedDict()
        self._max = max_items

    def _alive(self, key: str) -> bool:
        item = self._data.get(key)
        if item is None:
            return False
        exp, _ = item
        if exp is not None and exp < time.monotonic():
            self._data.pop(key, None)
            return False
        return True

    async def get(self, key: str) -> Any:
        if not self._alive(key):
            return None
        self._data.move_to_end(key)
        return json.loads(self._data[key][1])      # copies, like Redis: callers can't mutate the cache

    async def set(self, key: str, value: Any, ttl: int | None = None, nx: bool = False) -> bool:
        if nx and self._alive(key):
            return False
        self._data[key] = (time.monotonic() + ttl if ttl else None, json.dumps(value))
        self._data.move_to_end(key)
        while len(self._data) > self._max:
            self._data.popitem(last=False)
        return True

    async def delete(self, *keys: str) -> None:
        for k in keys:
            self._data.pop(k, None)

    async def incr(self, key: str, ttl: int | None = None) -> int:
        if self._alive(key):
            exp, raw = self._data[key]
            value = int(json.loads(raw)) + 1
        else:
            exp, value = (time.monotonic() + ttl if ttl else None), 1
        self._data[key] = (exp, json.dumps(value))
        return value

    async def ttl(self, key: str) -> int:
        if not self._alive(key):
            return -2
        exp = self._data[key][0]
        return -1 if exp is None else max(0, int(exp - time.monotonic()))

    async def ping(self) -> bool:
        return True

    async def size(self) -> int:
        return len(self._data)


class RedisBackend:
    name = "redis"

    def __init__(self, url: str):
        self.url = url
        self._client = None
        self._loop = None

    def client(self):
        import redis.asyncio as redis

        loop = asyncio.get_running_loop()
        if self._client is None or self._loop is not loop:   # serverless: new loop -> new client
            self._client = redis.from_url(self.url, decode_responses=True, socket_timeout=2,
                                          socket_connect_timeout=2, health_check_interval=30,
                                          retry_on_timeout=True)
            self._loop = loop
        return self._client

    async def get(self, key: str) -> Any:
        raw = await self.client().get(key)
        return None if raw is None else json.loads(raw)

    async def set(self, key: str, value: Any, ttl: int | None = None, nx: bool = False) -> bool:
        return bool(await self.client().set(key, json.dumps(value), ex=ttl, nx=nx))

    async def delete(self, *keys: str) -> None:
        if keys:
            await self.client().delete(*keys)

    async def incr(self, key: str, ttl: int | None = None) -> int:
        pipe = self.client().pipeline(transaction=True)
        pipe.incr(key)
        if ttl:
            pipe.expire(key, ttl, nx=True)
        res = await pipe.execute()
        return int(res[0])

    async def ttl(self, key: str) -> int:
        return int(await self.client().ttl(key))

    async def ping(self) -> bool:
        return bool(await self.client().ping())

    async def size(self) -> int:
        return int(await self.client().dbsize())


class Cache:
    def __init__(self) -> None:
        url = get_settings().cache_url
        self.backend: MemoryBackend | RedisBackend = RedisBackend(url) if url else MemoryBackend()
        self.fallback = MemoryBackend(max_items=1000)
        self.enabled = get_settings().cache_enabled
        self.stats = {"hit": 0, "miss": 0, "stale": 0, "error": 0, "bypass": 0}
        self._versions: dict[str, tuple[float, int]] = {}
        self._inflight: dict[str, asyncio.Future] = {}

    # -- low level, failure tolerant ------------------------------------
    async def _safe(self, coro_fn: Callable[[], Awaitable[Any]], default: Any = None) -> Any:
        try:
            return await coro_fn()
        except Exception as exc:          # Redis down must never take the shop down
            self.stats["error"] += 1
            log.warning("cache backend error: %s", exc)
            return default

    async def get_raw(self, key: str) -> Any:
        return await self._safe(lambda: self.backend.get(PREFIX + key))

    async def set_raw(self, key: str, value: Any, ttl: int | None = None, nx: bool = False) -> bool:
        return await self._safe(lambda: self.backend.set(PREFIX + key, value, ttl, nx), False)

    async def delete_raw(self, *keys: str) -> None:
        await self._safe(lambda: self.backend.delete(*(PREFIX + k for k in keys)))

    async def incr_raw(self, key: str, ttl: int | None = None) -> int | None:
        return await self._safe(lambda: self.backend.incr(PREFIX + key, ttl))

    # -- namespaces -------------------------------------------------------
    async def version(self, ns: str) -> int:
        memo = self._versions.get(ns)
        now = time.monotonic()
        if memo and now - memo[0] < VERSION_MEMO_SECONDS:
            return memo[1]
        v = int(await self.get_raw(f"ns:{ns}") or 0)
        self._versions[ns] = (now, v)
        return v

    async def invalidate(self, *namespaces: str) -> None:
        """Make every cached entry in these namespaces unreachable (O(1) each)."""
        for ns in dict.fromkeys(namespaces):
            await self.incr_raw(f"ns:{ns}")
            self._versions.pop(ns, None)

    # -- main API -----------------------------------------------------------
    async def get_or_load(self, ns: str, key: str, loader: Callable[[], Awaitable[Any]],
                          ttl: int = 60, stale_ttl: int = 300) -> Any:
        """Return the cached value for (ns, key), loading it on a miss.

        ttl: seconds the value is fresh.  stale_ttl: extra seconds it may be
        served stale while a single caller refreshes it.
        """
        if not self.enabled:
            self.stats["bypass"] += 1
            _mark("BYPASS")
            return jsonable_encoder(await loader())

        full_key = f"c:{ns}:v{await self.version(ns)}:{key}"
        entry = await self.get_raw(full_key)
        now = time.time()

        if entry is not None:
            if entry["exp"] > now:
                self.stats["hit"] += 1
                _mark("HIT")
                return entry["v"]
            # stale: one caller refreshes, the rest serve the stale copy
            if await self.set_raw(f"lock:{full_key}", 1, ttl=10, nx=True):
                _mark("REFRESH")
                return await self._load_and_store(full_key, loader, ttl, stale_ttl)
            self.stats["stale"] += 1
            _mark("STALE")
            return entry["v"]

        self.stats["miss"] += 1
        _mark("MISS")
        # single-flight inside this process
        pending = self._inflight.get(full_key)
        if pending is not None and pending.get_loop() is asyncio.get_running_loop():
            return await asyncio.shield(pending)
        fut = asyncio.get_running_loop().create_future()
        self._inflight[full_key] = fut
        try:
            value = await self._load_and_store(full_key, loader, ttl, stale_ttl)
            fut.set_result(value)
            return value
        except BaseException as exc:
            fut.set_exception(exc)
            fut.exception()            # mark retrieved so asyncio does not warn
            raise
        finally:
            self._inflight.pop(full_key, None)

    async def _load_and_store(self, full_key: str, loader, ttl: int, stale_ttl: int) -> Any:
        value = jsonable_encoder(await loader())
        await self.set_raw(full_key, {"v": value, "exp": time.time() + ttl}, ttl=ttl + stale_ttl)
        await self.delete_raw(f"lock:{full_key}")
        return value

    async def info(self) -> dict:
        reachable = await self._safe(self.backend.ping, False)
        keys = await self._safe(self.backend.size, None)
        total = self.stats["hit"] + self.stats["miss"] + self.stats["stale"]
        return {
            "backend": self.backend.name,
            "reachable": reachable,
            "keys": keys,
            "process_stats": dict(self.stats),
            "process_hit_ratio": round((self.stats["hit"] + self.stats["stale"]) / total, 3) if total else None,
        }


_cache: Cache | None = None


def get_cache() -> Cache:
    global _cache
    if _cache is None:
        _cache = Cache()
    return _cache


# Namespace names used across the app
NS_CATALOG = "catalog"          # product listings, category tree, search suggestions
NS_COUPONS = "coupons"
NS_ADMIN = "admin"              # dashboard + reports


def ns_product(product_id: int) -> str:
    return f"product:{product_id}"   # one product's detail page and reviews
