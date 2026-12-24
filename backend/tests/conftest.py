"""Test fixtures: a fresh, migrated and seeded Postgres database per test run.

Requires the local stack (`docker compose up -d`) or the CI service containers.
Override with TEST_DATABASE_ADMIN_URL / TEST_REDIS_URL.
"""

from __future__ import annotations

import os
import uuid

import psycopg
import pytest

ADMIN_URL = os.environ.get("TEST_DATABASE_ADMIN_URL", "postgresql://postgres:postgres@localhost:54329/postgres")
TEST_DB = "shopsphere_test"
TEST_URL = ADMIN_URL.rsplit("/", 1)[0] + f"/{TEST_DB}"
# The API under test logs in as the least-privilege role, exactly as in
# production, so a missing GRANT fails the suite instead of a deploy.
APP_ROLE_PASSWORD = "shop_app_test"
_host = ADMIN_URL.split("@", 1)[1].rsplit("/", 1)[0]
APP_URL = f"postgresql://shop_app:{APP_ROLE_PASSWORD}@{_host}/{TEST_DB}"
REDIS_URL = os.environ.get("TEST_REDIS_URL", "redis://localhost:63799/15")

# Configure the app before it is imported anywhere.
os.environ.update({"APP_ENV": "test", "DATABASE_URL": APP_URL, "REDIS_URL": REDIS_URL,
                   "SESSION_SECRET": "test-secret-" + "x" * 40, "CRON_SECRET": "test-cron-secret"})
os.environ.pop("POSTGRES_URL", None)


def _recreate_database() -> None:
    with psycopg.connect(ADMIN_URL, autocommit=True) as conn:
        conn.execute(f"drop database if exists {TEST_DB} with (force)")
        conn.execute(f"create database {TEST_DB}")
    from scripts.migrate import migrate
    migrate(TEST_URL, seed=True, status_only=False)
    with psycopg.connect(TEST_URL, autocommit=True) as conn:
        conn.execute(f"alter role shop_app with login password '{APP_ROLE_PASSWORD}'")


@pytest.fixture(scope="session", autouse=True)
def database():
    _recreate_database()
    import redis
    redis.from_url(REDIS_URL).flushdb()
    yield TEST_URL


@pytest.fixture(scope="session")
def app(database):
    from app.main import app as fastapi_app
    return fastapi_app


@pytest.fixture
async def client(app):
    import httpx
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        yield c


@pytest.fixture
async def make_client(app):
    """Factory for extra independent clients (separate cookie jars)."""
    import httpx
    clients = []

    async def factory():
        c = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")
        clients.append(c)
        return c
    yield factory
    for c in clients:
        await c.aclose()


@pytest.fixture
def sql(database):
    """Direct autocommit connection for arranging and asserting state."""
    from psycopg.rows import dict_row
    with psycopg.connect(database, autocommit=True, row_factory=dict_row) as conn:
        yield conn


async def login(client, email="aarav.sharma@example.com", password="password123"):
    r = await client.post("/svc/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return r.json()


async def admin_login(client, username="admin", password="admin123"):
    r = await client.post("/svc/api/admin/auth/login", json={"username": username, "password": password})
    assert r.status_code == 200, r.text
    return r.json()


async def register(client, **overrides):
    body = {"first_name": "Test", "last_name": "User", "email": f"t-{uuid.uuid4().hex[:10]}@example.com",
            "password": "s3cure-pass", "line1": "1 Test Street", "city": "Pune", "state": "Maharashtra",
            "postal_code": "411001"} | overrides
    r = await client.post("/svc/api/auth/register", json=body)
    assert r.status_code == 201, r.text
    return r.json() | {"email": body["email"]}


async def default_address(client) -> int:
    r = await client.get("/svc/api/checkout")
    return r.json()["addresses"][0]["address_id"]


async def fill_cart(client, items: dict[int, int]):
    for pid, qty in items.items():
        r = await client.post("/svc/api/cart/items", json={"product_id": pid, "quantity": qty})
        assert r.status_code == 200, r.text
