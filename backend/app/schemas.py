"""Request bodies. Validation here is for fast, friendly feedback; the
database constraints remain the authority (and enforce the same rules)."""

from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator


class Body(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")


class AddressIn(Body):
    label: str = Field("Home", max_length=30)
    line1: str = Field(min_length=3, max_length=150)
    line2: str | None = Field(None, max_length=150)
    city: str = Field(min_length=2, max_length=60)
    state: str = Field(min_length=2, max_length=60)
    postal_code: str = Field(pattern=r"^[0-9A-Za-z -]{3,10}$")
    is_default: bool = False


class RegisterIn(Body):
    first_name: str = Field(min_length=1, max_length=50)
    last_name: str = Field(min_length=1, max_length=50)
    email: EmailStr
    phone: str | None = Field(None, max_length=15)
    password: str = Field(min_length=8, max_length=128)
    line1: str = Field(min_length=3, max_length=150)
    line2: str | None = Field(None, max_length=150)
    city: str = Field(min_length=2, max_length=60)
    state: str = Field(min_length=2, max_length=60)
    postal_code: str = Field(pattern=r"^[0-9A-Za-z -]{3,10}$")

    @field_validator("phone")
    @classmethod
    def _phone(cls, v: str | None) -> str | None:
        return v or None


class LoginIn(Body):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class AdminLoginIn(Body):
    username: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=1, max_length=128)


class CartItemIn(Body):
    product_id: int = Field(gt=0)
    quantity: int = Field(1, ge=1, le=20)


class CartQtyIn(Body):
    quantity: int = Field(ge=0, le=20)     # 0 removes the line


PaymentMethod = Literal["CARD", "UPI", "NETBANKING", "COD"]


class QuoteIn(Body):
    coupon: str | None = Field(None, max_length=20)


class CheckoutIn(Body):
    address_id: int = Field(gt=0)
    method: PaymentMethod
    coupon: str | None = Field(None, max_length=20)


class ReviewIn(Body):
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(None, max_length=500)


OrderStatus = Literal["PENDING", "CONFIRMED", "SHIPPED", "DELIVERED", "CANCELLED"]


class StatusUpdateIn(Body):
    status: OrderStatus
    carrier: str | None = Field(None, max_length=50)
    tracking_no: str | None = Field(None, max_length=40)


class ProductIn(Body):
    sku: str = Field(min_length=2, max_length=30)
    name: str = Field(min_length=2, max_length=120)
    description: str | None = Field(None, max_length=4000)
    category_id: int = Field(gt=0)
    supplier_id: int | None = Field(None, gt=0)
    unit_price: float = Field(ge=0, le=10_000_000)
    reorder_level: int = Field(10, ge=0, le=100_000)
    is_active: bool = True
    opening_stock: int = Field(0, ge=0, le=100_000)

    @field_validator("sku")
    @classmethod
    def _sku(cls, v: str) -> str:
        return v.upper()


class RestockIn(Body):
    qty: int = Field(gt=0, le=100_000)


class AdjustIn(Body):
    delta: int = Field(ge=-100_000, le=100_000)
    note: str = Field(min_length=3, max_length=200)


class CouponIn(Body):
    code: str = Field(min_length=3, max_length=20)
    description: str | None = Field(None, max_length=120)
    discount_pct: float
    min_order_amt: float = Field(0, ge=0)
    valid_from: date
    valid_to: date

    @field_validator("code")
    @classmethod
    def _code(cls, v: str) -> str:
        return v.upper()

    @model_validator(mode="after")
    def _dates(self) -> CouponIn:
        # Deliberately NOT validating discount_pct range here: the database's
        # chk_coupon_pct constraint is the rule (report test T11).
        return self
