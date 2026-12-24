"""Customer and admin authentication."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response

from app import db
from app.config import get_settings
from app.deps import (
    ADMIN_COOKIE,
    CUSTOMER_COOKIE,
    csrf_guard,
    current_admin,
    optional_customer,
    revoke_session,
    set_session_cookie,
)
from app.errors import Unauthorized
from app.ratelimit import client_ip, enforce
from app.schemas import AdminLoginIn, LoginIn, RegisterIn
from app.security import Session, hash_password, verify_password

router = APIRouter(tags=["auth"], dependencies=[Depends(csrf_guard)])


def _customer_ttl() -> int:
    return get_settings().customer_session_days * 86400


@router.post("/auth/register", status_code=201)
async def register(body: RegisterIn, request: Request, response: Response):
    await enforce("register", client_ip(request), limit=5, window_seconds=600)
    pw_hash = await hash_password(body.password)
    # customer + default address in ONE transaction (sp_register_customer)
    cid = await db.fetch_val(
        "select shop.sp_register_customer(%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
        (body.first_name, body.last_name, body.email, body.phone, pw_hash,
         body.line1, body.line2, body.city, body.state, body.postal_code))
    set_session_cookie(response, CUSTOMER_COOKIE, cid, "customer", body.first_name, _customer_ttl())
    return {"customer_id": cid, "first_name": body.first_name}


@router.post("/auth/login")
async def login(body: LoginIn, request: Request, response: Response):
    email = body.email.lower()
    await enforce("login-ip", client_ip(request), limit=20, window_seconds=300)
    await enforce("login-email", email, limit=8, window_seconds=300)
    user = await db.fetch_one(
        "select customer_id, first_name, password_hash from shop.customers where email = %s", (email,))
    if not await verify_password(user["password_hash"] if user else None, body.password):
        raise Unauthorized("Invalid email or password.")
    set_session_cookie(response, CUSTOMER_COOKIE, user["customer_id"], "customer", user["first_name"],
                       _customer_ttl())
    return {"customer_id": user["customer_id"], "first_name": user["first_name"]}


@router.post("/auth/logout")
async def logout(request: Request, response: Response):
    await revoke_session(request, response, CUSTOMER_COOKIE)
    return {"ok": True}


@router.get("/auth/me")
async def me(sess: Session | None = Depends(optional_customer)):
    if sess is None:
        return {"authenticated": False}
    row = await db.fetch_one(
        """select c.customer_id, c.first_name, c.last_name, c.email,
                  (select coalesce(sum(quantity), 0)::int from shop.cart_items where customer_id = c.customer_id)
                      as cart_count
             from shop.customers c where c.customer_id = %s""", (sess.sub,))
    if row is None:
        return {"authenticated": False}
    return {"authenticated": True, **row}


# --------------------------------------------------------------------- admin
@router.post("/admin/auth/login")
async def admin_login(body: AdminLoginIn, request: Request, response: Response):
    await enforce("admin-login-ip", client_ip(request), limit=10, window_seconds=300)
    await enforce("admin-login-user", body.username.lower(), limit=5, window_seconds=300)
    user = await db.fetch_one(
        "select admin_id, username, full_name, role, password_hash from shop.admins where username = %s",
        (body.username,))
    if not await verify_password(user["password_hash"] if user else None, body.password):
        raise Unauthorized("Invalid username or password.")
    await db.execute("update shop.admins set last_login_at = now() where admin_id = %s", (user["admin_id"],))
    role = user["role"].lower()
    set_session_cookie(response, ADMIN_COOKIE, user["admin_id"], role, user["username"],
                       get_settings().admin_session_hours * 3600)
    return {"admin_id": user["admin_id"], "username": user["username"], "full_name": user["full_name"],
            "role": role}


@router.post("/admin/auth/logout")
async def admin_logout(request: Request, response: Response):
    await revoke_session(request, response, ADMIN_COOKIE)
    return {"ok": True}


@router.get("/admin/auth/me")
async def admin_me(sess: Session = Depends(current_admin)):
    row = await db.fetch_one("select admin_id, username, full_name, role from shop.admins where admin_id = %s",
                             (sess.sub,))
    if row is None:
        raise Unauthorized("Admin sign-in required.")
    return {**row, "role": row["role"].lower()}
