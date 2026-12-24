"""Health checks and the cron-triggered job endpoint."""

from __future__ import annotations

import hmac
import time

from fastapi import APIRouter, Header, Query

from app import db, queue
from app.cache import get_cache
from app.config import get_settings
from app.errors import Unauthorized

router = APIRouter(tags=["system"])


@router.get("/health")
async def health():
    """Liveness: the function is up (does not touch dependencies)."""
    s = get_settings()
    return {"status": "ok", "env": s.app_env, "version": s.version}


@router.get("/health/ready")
async def ready():
    """Readiness: database, cache and queue backlog."""
    checks: dict = {}
    t = time.perf_counter()
    try:
        await db.fetch_val("select 1")
        checks["database"] = {"ok": True, "ms": round((time.perf_counter() - t) * 1000, 1)}
    except Exception as exc:
        checks["database"] = {"ok": False, "error": type(exc).__name__}
    info = await get_cache().info()
    checks["cache"] = {"ok": bool(info["reachable"]), "backend": info["backend"]}
    try:
        backlog = {m["queue_name"]: m["queue_length"] for m in await queue.metrics()}
        checks["queues"] = {"ok": True, "backlog": backlog}
    except Exception as exc:
        checks["queues"] = {"ok": False, "error": type(exc).__name__}
    problems = get_settings().config_problems
    checks["config"] = {"ok": not problems, **({"problems": problems} if problems else {})}
    ok = checks["database"]["ok"] and not problems
    from fastapi.responses import JSONResponse
    return JSONResponse({"status": "ok" if ok else "degraded", "checks": checks}, status_code=200 if ok else 503)


def _authorise(authorization: str | None) -> None:
    secret = get_settings().cron_secret
    if not secret:
        if get_settings().is_production:
            raise Unauthorized("CRON_SECRET is not configured.")
        return                                  # local development: open
    expected = f"Bearer {secret}"
    if not authorization or not hmac.compare_digest(authorization, expected):
        raise Unauthorized("Invalid cron credentials.")


@router.api_route("/internal/jobs/run", methods=["GET", "POST"])
async def run_jobs(authorization: str | None = Header(None), scheduled: bool = Query(False),
                   budget: float = Query(20, ge=1, le=50)):
    """Drain the queues. Called every minute by Supabase pg_cron (pg_net) and
    by Vercel Cron, with `Authorization: Bearer $CRON_SECRET`."""
    _authorise(authorization)
    from app.jobs.worker import run_once
    return await run_once(time_budget_s=budget, scheduled=scheduled)
