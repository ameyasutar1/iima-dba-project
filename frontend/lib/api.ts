// Typed fetch wrapper for the FastAPI backend (same origin: /svc/api).

export const API_BASE = "/svc/api";

export class ApiError extends Error {
  status: number;
  code: string;
  fields?: Record<string, string>;
  constructor(status: number, code: string, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

type Options = {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
};

export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json", ...opts.headers };
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(API_BASE + path, {
      method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: "same-origin",
      signal: opts.signal,
    });
  } catch {
    throw new ApiError(0, "network", "Can't reach the server. Check your connection and try again.");
  }
  const text = await res.text();
  const data = text ? safeJson(text) : null;
  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string; fields?: Record<string, string> } })?.error;
    throw new ApiError(res.status, err?.code ?? "http_" + res.status, err?.message ?? res.statusText, err?.fields);
  }
  return data as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return "Something went wrong.";
}

export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== null && v !== undefined && v !== "" && v !== false) sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? "?" + s : "";
}

// ------------------------------------------------------------------ types
export type OrderStatus = "PENDING" | "CONFIRMED" | "SHIPPED" | "DELIVERED" | "CANCELLED";
export type PaymentMethod = "CARD" | "UPI" | "NETBANKING" | "COD";

export interface Category {
  category_id: number;
  name: string;
  parent_id: number | null;
  description: string | null;
  path: string;
  depth: number;
  product_count: number;
}

export interface ProductCard {
  product_id: number;
  sku: string;
  name: string;
  description: string | null;
  unit_price: number;
  stock_qty: number;
  reorder_level: number;
  category_id: number;
  category: string;
  avg_rating: number | null;
  n_reviews: number;
  units_sold: number;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  pages?: number;
}

export interface ProductDetail extends ProductCard {
  is_active: boolean;
  parent_category_id: number | null;
  parent_category: string | null;
  supplier: string | null;
  bought_together: { product_id: number; name: string; unit_price: number; category: string; times_together: number }[];
  related: { product_id: number; name: string; unit_price: number; category: string; avg_rating: number | null }[];
}

export interface Review {
  review_id: number;
  rating: number;
  comment: string | null;
  created_at: string;
  reviewer: string;
}

export interface CartItem {
  product_id: number;
  quantity: number;
  name: string;
  sku: string;
  unit_price: number;
  stock_qty: number;
  is_active: boolean;
  line_total: number;
  category: string;
}

export interface Cart {
  items: CartItem[];
  subtotal: number;
  count: number;
  issues: string[];
}

export interface Address {
  address_id: number;
  label: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  is_default: boolean;
}

export interface Coupon {
  code: string;
  description: string | null;
  discount_pct: number;
  min_order_amt: number;
}

export interface Quote {
  item_count: number;
  units: number;
  subtotal: number;
  coupon_code: string | null;
  discount_pct: number | null;
  discount: number;
  tax: number;
  shipping_fee: number;
  total: number;
}

export interface OrderSummary {
  order_id: number;
  order_date: string;
  status: OrderStatus;
  customer_id: number;
  customer_name: string;
  email: string;
  city: string;
  state: string;
  item_count: number;
  coupon_code: string | null;
  subtotal: number;
  discount: number;
  tax: number;
  shipping_fee: number;
  total: number;
  payment_method: PaymentMethod;
  payment_status: string;
}

export interface Notification {
  notification_id?: number;
  audience?: string;
  recipient?: string;
  template: string;
  subject: string;
  body?: string;
  status: string;
  attempts?: number;
  ref_order_id?: number | null;
  created_at: string;
  sent_at: string | null;
}

export interface OrderDetail extends OrderSummary {
  items: { product_id: number; quantity: number; unit_price: number; line_total: number; name: string; sku: string }[];
  history: { old_status: OrderStatus | null; new_status: OrderStatus; changed_by: string; changed_at: string }[];
  shipment: { carrier: string; tracking_no: string; shipped_at: string; delivered_at: string | null } | null;
  payment: { method: PaymentMethod; amount: number; status: string; txn_ref: string | null; paid_at: string | null } | null;
  address: { label: string; line1: string; line2: string | null; city: string; state: string; postal_code: string; country: string } | null;
  notifications: Notification[];
  next_status?: OrderStatus[];
}

export interface Me {
  authenticated: boolean;
  customer_id?: number;
  first_name?: string;
  last_name?: string;
  email?: string;
  cart_count?: number;
}

export interface AdminMe {
  admin_id: number;
  username: string;
  full_name: string;
  role: "admin" | "ops";
}
