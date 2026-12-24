"""Application settings, read from environment variables (and backend/.env locally).

Names match what the Vercel <-> Supabase and Vercel <-> Upstash integrations
inject, so production needs only the secrets that are ours: SESSION_SECRET and
CRON_SECRET.
"""

from __future__ import annotations

import os
from functools import lru_cache
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def _detect_env() -> str:
    vercel_env = os.environ.get("VERCEL_ENV")          # production | preview | development
    if vercel_env in ("production", "preview"):
        return "production"
    return os.environ.get("APP_ENV", "development")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", case_sensitive=False)

    app_env: Literal["development", "test", "production"] = Field(default_factory=_detect_env)
    version: str = Field(default_factory=lambda: os.environ.get("VERCEL_GIT_COMMIT_SHA", "dev")[:7])

    # --- database -------------------------------------------------------
    # DATABASE_URL (least-privilege shop_app role) wins; otherwise the Supabase
    # integration's pooled URL. Serverless functions must use the pooler.
    database_url: str | None = None
    postgres_url: str | None = None
    db_pool_min: int = 1
    db_pool_max: int = 5
    db_connect_timeout: int = 10

    # --- cache / rate limits ---------------------------------------------
    redis_url: str | None = None
    kv_url: str | None = None                 # Upstash via the Vercel marketplace
    cache_enabled: bool = True

    # --- auth -------------------------------------------------------------
    session_secret: str | None = None
    customer_session_days: int = 7
    admin_session_hours: int = 12

    # --- jobs / email -----------------------------------------------------
    cron_secret: str | None = None
    resend_api_key: str | None = None
    email_from: str = "ShopSphere <orders@shopsphere.local>"
    ops_email: str = "ops@shopsphere.local"
    public_base_url: str | None = None
    vercel_project_production_url: str | None = None

    enable_docs: bool | None = None

    @model_validator(mode="after")
    def _finalise(self) -> Settings:
        if not (self.database_url or self.postgres_url):
            raise ValueError("Set DATABASE_URL (or POSTGRES_URL from the Supabase integration)")
        if self.is_production:
            # Never fall back to a known secret in production. Boot anyway so the
            # public catalogue keeps working; sign-in returns 503 and
            # /health/ready reports the problem (see `config_problems`).
            if self.session_secret and len(self.session_secret) < 32:
                self.session_secret = None
        elif not self.session_secret:
            self.session_secret = "dev-only-insecure-session-secret-change-me-0000"  # noqa: S105 (dev only)
        if self.enable_docs is None:
            self.enable_docs = not self.is_production
        return self

    @property
    def config_problems(self) -> list[str]:
        problems = []
        if not self.session_secret:
            problems.append("SESSION_SECRET is not set (32+ random characters); sign-in is disabled")
        if self.is_production and not self.cron_secret:
            problems.append("CRON_SECRET is not set; scheduled queue draining is rejected")
        return problems

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def dsn(self) -> str:
        return clean_dsn(self.database_url or self.postgres_url or "")

    @property
    def cache_url(self) -> str | None:
        return self.redis_url or self.kv_url

    @property
    def base_url(self) -> str:
        if self.public_base_url:
            return self.public_base_url.rstrip("/")
        if self.vercel_project_production_url:
            return "https://" + self.vercel_project_production_url
        return "http://localhost:3000"


def clean_dsn(url: str) -> str:
    """Keep only query parameters libpq understands (Supabase URLs add `supa=`, `pgbouncer=`)."""
    if "?" not in url:
        return url
    base, query = url.split("?", 1)
    allowed = {"sslmode", "connect_timeout", "application_name", "options", "target_session_attrs"}
    keep = [p for p in query.split("&") if p.split("=", 1)[0] in allowed]
    return base + ("?" + "&".join(keep) if keep else "")


@lru_cache
def get_settings() -> Settings:
    return Settings()
