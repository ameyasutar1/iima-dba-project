"""Password hashing and session tokens.

Passwords: salted PBKDF2-HMAC-SHA256, 600,000 iterations, stored in Werkzeug's
format (pbkdf2:sha256:600000$salt$hex) so the report's seeded hashes verify.
Hashing is CPU-bound (~0.3 s), so it runs in a worker thread.

Sessions: short JWTs (HS256) in httpOnly, SameSite=Lax cookies. Each token
has a jti so logout can revoke it before expiry (denylist in the cache).
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import secrets
import time
import uuid
from dataclasses import dataclass

import jwt

from app.config import get_settings

ITERATIONS = 600_000
SALT_CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"


def _pbkdf2(password: str, salt: str, iterations: int) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), iterations).hex()


def hash_password_sync(password: str) -> str:
    salt = "".join(secrets.choice(SALT_CHARS) for _ in range(16))
    return f"pbkdf2:sha256:{ITERATIONS}${salt}${_pbkdf2(password, salt, ITERATIONS)}"


def verify_password_sync(stored: str, password: str) -> bool:
    try:
        method, salt, digest = stored.split("$", 2)
        algo, hash_name, iterations = method.split(":")
    except ValueError:
        return False
    if algo != "pbkdf2" or hash_name != "sha256":
        return False
    return hmac.compare_digest(_pbkdf2(password, salt, int(iterations)), digest)


# Verified against when the user does not exist: it costs the same 600k
# iterations and never matches, so response times cannot reveal which emails
# have accounts. (A constant, so importing this module stays cheap.)
DUMMY_HASH = f"pbkdf2:sha256:{ITERATIONS}$NoSuchUserSalt00${'0' * 64}"


async def hash_password(password: str) -> str:
    return await asyncio.to_thread(hash_password_sync, password)


async def verify_password(stored: str | None, password: str) -> bool:
    return await asyncio.to_thread(verify_password_sync, stored or DUMMY_HASH, password) and stored is not None


@dataclass(frozen=True)
class Session:
    sub: int
    role: str            # customer | admin | ops
    name: str
    jti: str
    exp: int

    @property
    def is_admin(self) -> bool:
        return self.role in ("admin", "ops")


def issue_token(sub: int, role: str, name: str, ttl_seconds: int) -> tuple[str, Session]:
    if not get_settings().session_secret:
        from app.errors import AppError
        raise AppError("Sign-in is temporarily unavailable. The server is missing its session key.",
                       status=503, code="auth_unconfigured")
    now = int(time.time())
    sess = Session(sub=sub, role=role, name=name, jti=uuid.uuid4().hex, exp=now + ttl_seconds)
    token = jwt.encode(
        {"sub": str(sub), "role": role, "name": name, "jti": sess.jti, "iat": now, "exp": sess.exp,
         "iss": "shopsphere"},
        get_settings().session_secret, algorithm="HS256",
    )
    return token, sess


def decode_token(token: str) -> Session | None:
    if not get_settings().session_secret:
        return None
    try:
        data = jwt.decode(token, get_settings().session_secret, algorithms=["HS256"], issuer="shopsphere",
                          options={"require": ["exp", "sub", "jti", "role"]})
        return Session(sub=int(data["sub"]), role=data["role"], name=data.get("name", ""),
                       jti=data["jti"], exp=int(data["exp"]))
    except (jwt.PyJWTError, ValueError, KeyError):
        return None
