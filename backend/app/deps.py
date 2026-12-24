"""Request dependencies: authentication, roles, CSRF defence."""

from __future__ import annotations

import time

from fastapi import Depends, Request, Response

from app.cache import get_cache
from app.config import get_settings
from app.errors import Forbidden, Unauthorized
from app.security import Session, decode_token, issue_token

CUSTOMER_COOKIE = "ss_session"
ADMIN_COOKIE = "ss_admin"


async def _session_from_cookie(request: Request, cookie: str) -> Session | None:
    token = request.cookies.get(cookie)
    if not token:
        return None
    sess = decode_token(token)
    if sess is None:
        return None
    if await get_cache().get_raw(f"deny:{sess.jti}"):      # revoked at logout
        return None
    return sess


async def optional_customer(request: Request) -> Session | None:
    sess = await _session_from_cookie(request, CUSTOMER_COOKIE)
    return sess if sess and sess.role == "customer" else None


async def current_customer(sess: Session | None = Depends(optional_customer)) -> Session:
    if sess is None:
        raise Unauthorized("Please sign in to continue.")
    return sess


async def current_admin(request: Request) -> Session:
    sess = await _session_from_cookie(request, ADMIN_COOKIE)
    if sess is None or not sess.is_admin:
        raise Unauthorized("Admin sign-in required.")
    return sess


async def require_full_admin(sess: Session = Depends(current_admin)) -> Session:
    """Catalogue, coupons and system actions: ADMIN only (OPS processes orders)."""
    if sess.role != "admin":
        raise Forbidden("This action needs the ADMIN role.")
    return sess


def set_session_cookie(response: Response, cookie: str, sub: int, role: str, name: str, ttl: int) -> Session:
    token, sess = issue_token(sub, role, name, ttl)
    response.set_cookie(cookie, token, max_age=ttl, httponly=True, samesite="lax",
                        secure=get_settings().is_production, path="/")
    return sess


async def revoke_session(request: Request, response: Response, cookie: str) -> None:
    token = request.cookies.get(cookie)
    sess = decode_token(token) if token else None
    if sess:
        await get_cache().set_raw(f"deny:{sess.jti}", 1, ttl=max(1, sess.exp - int(time.time())))
    response.delete_cookie(cookie, path="/", samesite="lax", secure=get_settings().is_production,
                           httponly=True)


async def csrf_guard(request: Request) -> None:
    """State-changing requests must be same-origin JSON.

    SameSite=Lax cookies already stop cross-site POSTs from carrying the
    session; requiring application/json (which cross-site forms cannot send
    without a CORS preflight we never grant) closes the remaining gap.
    """
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return
    ctype = request.headers.get("content-type", "")
    if request.headers.get("content-length", "0") not in ("0", "") and not ctype.startswith("application/json"):
        raise Forbidden("Requests must be sent as JSON.")
