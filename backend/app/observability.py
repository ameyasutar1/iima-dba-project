"""Structured JSON logs, request ids, timing and security headers."""

from __future__ import annotations

import json
import logging
import sys
import time
import uuid

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

from app.cache import cache_status


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {"ts": round(record.created, 3), "level": record.levelname.lower(),
                   "logger": record.name, "msg": record.getMessage()}
        for key in ("request_id", "method", "path", "status", "duration_ms", "cache", "job"):
            if hasattr(record, key):
                payload[key] = getattr(record, key)
        if record.exc_info:
            payload["exc"] = self.formatException(record.exc_info)
        return json.dumps(payload, default=str)


def configure_logging(level: str = "INFO") -> None:
    root = logging.getLogger()
    if any(isinstance(h.formatter, JsonFormatter) for h in root.handlers):
        return
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    root.handlers = [handler]
    root.setLevel(level)
    for noisy in ("uvicorn.access", "httpx", "psycopg.pool"):
        logging.getLogger(noisy).setLevel(logging.WARNING)


access_log = logging.getLogger("shopsphere.access")

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
}


class RequestContextMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        request_id = request.headers.get("x-vercel-id") or request.headers.get("x-request-id") or uuid.uuid4().hex
        request.state.request_id = request_id
        holder: dict = {}
        token = cache_status.set(holder)
        start = time.perf_counter()
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
        finally:
            duration = round((time.perf_counter() - start) * 1000, 1)
            cache = holder.get("status")
            cache_status.reset(token)
            access_log.info("request", extra={"request_id": request_id, "method": request.method,
                                              "path": request.url.path, "status": status,
                                              "duration_ms": duration, "cache": cache})
        response.headers["X-Request-Id"] = request_id
        response.headers["Server-Timing"] = f"app;dur={duration}"
        if cache:
            response.headers["X-Cache"] = cache
        for k, v in SECURITY_HEADERS.items():
            response.headers.setdefault(k, v)
        if "Cache-Control" not in response.headers:
            response.headers["Cache-Control"] = "no-store"
        return response
