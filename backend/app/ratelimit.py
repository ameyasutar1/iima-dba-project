"""Fixed-window rate limiting on the shared cache (Redis INCR + EXPIRE).

Used on credential and checkout endpoints to blunt brute-force and abuse.
If the cache is unreachable, requests are allowed (fail open): availability
of the shop matters more than a perfect limit.
"""

from __future__ import annotations

import time

from fastapi import Request

from app.cache import get_cache
from app.config import get_settings
from app.errors import RateLimited


def client_ip(request: Request) -> str:
    # Vercel's edge sets x-real-ip / x-forwarded-for; never trust these off-platform in prod.
    for header in ("x-real-ip", "x-forwarded-for"):
        value = request.headers.get(header)
        if value:
            return value.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


async def enforce(bucket: str, identity: str, limit: int, window_seconds: int) -> None:
    if get_settings().app_env == "test" and not bucket.startswith("test"):
        return
    window = int(time.time() // window_seconds)
    count = await get_cache().incr_raw(f"rl:{bucket}:{identity}:{window}", ttl=window_seconds + 1)
    if count is not None and count > limit:
        retry = window_seconds - int(time.time() % window_seconds)
        raise RateLimited(f"Too many attempts. Please wait {retry} seconds and try again.",
                          headers={"Retry-After": str(retry)})
