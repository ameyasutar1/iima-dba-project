"""ShopSphere API (FastAPI). Mounted at /svc/api by Vercel Services."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI

from app import errors
from app.config import get_settings
from app.db import close_pool
from app.observability import RequestContextMiddleware, configure_logging
from app.routers import admin, auth, catalog, shop, system

PREFIX = "/svc/api"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    await close_pool()


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging()
    for problem in settings.config_problems:
        logging.getLogger("shopsphere.config").error("configuration problem: %s", problem)
    app = FastAPI(
        title="ShopSphere API",
        version="1.0.0",
        description="E-commerce order management system: catalogue, cart, checkout, orders, back office.",
        docs_url=f"{PREFIX}/docs" if settings.enable_docs else None,
        redoc_url=None,
        openapi_url=f"{PREFIX}/openapi.json" if settings.enable_docs else None,
        lifespan=lifespan,
    )
    app.add_middleware(RequestContextMiddleware)
    errors.register(app)

    api = APIRouter(prefix=PREFIX)
    for module in (system, catalog, auth, shop, admin):
        api.include_router(module.router)
    app.include_router(api)
    return app


app = create_app()
