"""Error model and translation of database errors into API responses.

Business rules raise SQLSTATE P0001 inside triggers and functions; their
message reaches the user unchanged, so the database stays the single source
of truth for rule wording (e.g. 'Insufficient stock for "Air Fryer 4.2L"').
"""

from __future__ import annotations

import logging

import psycopg
from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from psycopg import errors as pg

log = logging.getLogger("shopsphere.errors")


class AppError(Exception):
    status = 400
    code = "bad_request"

    def __init__(self, message: str, *, status: int | None = None, code: str | None = None,
                 headers: dict[str, str] | None = None):
        super().__init__(message)
        self.message = message
        self.status = status or self.status
        self.code = code or self.code
        self.headers = headers


class NotFound(AppError):
    status, code = 404, "not_found"


class Unauthorized(AppError):
    status, code = 401, "unauthorized"


class Forbidden(AppError):
    status, code = 403, "forbidden"


class Conflict(AppError):
    status, code = 409, "conflict"


class RateLimited(AppError):
    status, code = 429, "rate_limited"


UNIQUE_MESSAGES = {
    "uq_customer_email": "An account with this email already exists.",
    "uq_review": "You have already reviewed this product.",
    "products_sku_key": "A product with this SKU already exists.",
    "coupons_pkey": "A coupon with this code already exists.",
    "categories_name_key": "A category with this name already exists.",
    "uq_address_one_default": "Only one address can be the default.",
}

CHECK_MESSAGES = {
    "chk_coupon_pct": "Discount must be greater than 0% and at most 90%.",
    "chk_coupon_dates": "The coupon's end date must be on or after its start date.",
    "chk_coupon_code": "Coupon codes are 3-20 characters: A-Z, 0-9, '-' or '_'.",
    "chk_cart_qty": "Quantity per item must be between 1 and 20.",
    "chk_review_rating": "Rating must be between 1 and 5.",
    "chk_product_price": "Price cannot be negative.",
    "chk_product_stock": "Stock cannot go below zero.",
    "chk_customer_email": "Please enter a valid email address.",
    "chk_customer_phone": "Please enter a valid phone number.",
}

FK_MESSAGES = {
    "fk_product_category": "This category still has products and cannot be deleted.",
    "fk_order_address": "This address is used by an order and cannot be deleted.",
    "fk_cart_product": "That product does not exist.",
    "fk_review_product": "That product does not exist.",
}


def _body(code: str, message: str, request: Request, **extra) -> dict:
    return {"error": {"code": code, "message": message,
                      "request_id": getattr(request.state, "request_id", None), **extra}}


def db_error_response(exc: psycopg.Error, request: Request) -> JSONResponse:
    diag = exc.diag
    constraint = diag.constraint_name or ""
    if isinstance(exc, pg.RaiseException):
        return JSONResponse(_body("business_rule", diag.message_primary or str(exc), request), 422)
    if isinstance(exc, pg.UniqueViolation):
        msg = UNIQUE_MESSAGES.get(constraint, "That value already exists (duplicate entry).")
        return JSONResponse(_body("duplicate", msg, request, constraint=constraint), 409)
    if isinstance(exc, pg.CheckViolation):
        msg = CHECK_MESSAGES.get(constraint, f"A value violates a database CHECK constraint: {constraint}")
        return JSONResponse(_body("check_violation", msg, request, constraint=constraint), 422)
    if isinstance(exc, pg.ForeignKeyViolation):
        msg = FK_MESSAGES.get(constraint, "This record is linked to other data, so the change is not allowed.")
        return JSONResponse(_body("foreign_key", msg, request, constraint=constraint), 409)
    if isinstance(exc, pg.NotNullViolation):
        return JSONResponse(_body("missing_value", f"{diag.column_name} is required.", request), 422)
    if isinstance(exc, pg.InvalidTextRepresentation | pg.NumericValueOutOfRange | pg.InvalidDatetimeFormat):
        return JSONResponse(_body("invalid_value", "One of the values is not valid.", request), 422)
    if isinstance(exc, pg.LockNotAvailable | pg.DeadlockDetected | pg.SerializationFailure):
        return JSONResponse(_body("busy", "The store is busy - please try again.", request), 409)
    if isinstance(exc, pg.QueryCanceled):
        return JSONResponse(_body("timeout", "The request took too long. Please try again.", request), 503)
    if isinstance(exc, psycopg.OperationalError):
        log.error("database unavailable: %s", exc)
        return JSONResponse(_body("db_unavailable", "The database is temporarily unavailable.", request),
                            503, headers={"Retry-After": "5"})
    log.exception("unhandled database error", exc_info=exc)
    return JSONResponse(_body("db_error", "Unexpected database error.", request), 500)


def register(app) -> None:
    @app.exception_handler(AppError)
    async def _app_error(request: Request, exc: AppError):
        return JSONResponse(_body(exc.code, exc.message, request), exc.status, headers=exc.headers)

    @app.exception_handler(psycopg.Error)
    async def _db_error(request: Request, exc: psycopg.Error):
        return db_error_response(exc, request)

    @app.exception_handler(RequestValidationError)
    async def _validation(request: Request, exc: RequestValidationError):
        fields = {}
        for e in exc.errors():
            loc = [str(x) for x in e.get("loc", []) if x not in ("body", "query", "path")]
            fields[".".join(loc) or "request"] = e.get("msg", "Invalid value").removeprefix("Value error, ")
        first = next(iter(fields.items()), ("request", "Invalid request"))
        return JSONResponse(_body("validation", f"{first[0]}: {first[1]}", request, fields=fields), 422)

    @app.exception_handler(Exception)
    async def _unhandled(request: Request, exc: Exception):
        log.exception("unhandled error", exc_info=exc)
        return JSONResponse(_body("internal", "Something went wrong on our side.", request), 500)
