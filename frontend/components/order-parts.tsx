"use client";

import { CheckCircle2, Circle, Mail, XCircle } from "lucide-react";
import type { OrderDetail, OrderStatus } from "@/lib/api";
import { cn, dateTime, money } from "@/lib/format";
import { Badge, Card, CardHeader, PaymentBadge, statusLabel } from "./ui";

const FLOW: OrderStatus[] = ["PENDING", "CONFIRMED", "SHIPPED", "DELIVERED"];

/** Progress stepper + the audit trail written by the database triggers. */
export function OrderTimeline({ order }: { order: OrderDetail }) {
  const cancelled = order.status === "CANCELLED";
  // Every step up to the furthest one recorded counts as reached (an order
  // created as CONFIRMED never logs a PENDING row, but it did pass through it).
  const logged = new Set(order.history.map((h) => h.new_status));
  const furthest = Math.max(FLOW.indexOf(order.status), ...FLOW.map((s, i) => (logged.has(s) ? i : -1)));
  const reached = new Set<OrderStatus>([...FLOW.slice(0, furthest + 1), ...logged]);
  const when = (s: OrderStatus) => order.history.find((h) => h.new_status === s)?.changed_at;
  const steps = cancelled ? [...FLOW.filter((s) => reached.has(s)), "CANCELLED" as OrderStatus] : FLOW;

  return (
    <Card>
      <CardHeader title="Order timeline" subtitle="Every status change is recorded by a database trigger" />
      <ol className="px-5 py-4">
        {steps.map((s, i) => {
          const done = reached.has(s);
          const isCancel = s === "CANCELLED";
          return (
            <li key={s} className="relative flex gap-3 pb-5 last:pb-0">
              {i < steps.length - 1 && (
                <span className="absolute left-[9px] top-6 h-[calc(100%-20px)] w-0.5 overflow-hidden rounded-full bg-zinc-200" aria-hidden>
                  {reached.has(steps[i + 1]) && (
                    <span className={cn("timeline-fill absolute inset-0", steps[i + 1] === "CANCELLED" ? "bg-red-300" : "bg-brand-500")} style={{ animationDelay: `${i * 140}ms` }} />
                  )}
                </span>
              )}
              {isCancel ? (
                <XCircle className="relative size-5 shrink-0 text-red-600" aria-hidden />
              ) : done ? (
                <CheckCircle2 className="relative size-5 shrink-0 text-brand-500 animate-pop-in" style={{ animationDelay: `${i * 140}ms` }} aria-hidden />
              ) : (
                <Circle className="relative size-5 shrink-0 text-zinc-300" aria-hidden />
              )}
              <div className="-mt-0.5">
                <div className={cn("text-sm font-medium", done ? "text-zinc-900" : "text-zinc-400")}>{statusLabel(s)}</div>
                {done && when(s) && (
                  <div className="text-xs text-zinc-500">
                    {dateTime(when(s))} · by {order.history.find((h) => h.new_status === s)?.changed_by}
                  </div>
                )}
                {s === "SHIPPED" && order.shipment && (
                  <div className="mt-1 text-xs text-zinc-600">
                    {order.shipment.carrier} · tracking <span className="font-mono">{order.shipment.tracking_no}</span>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

export function OrderTotals({ order }: { order: OrderDetail }) {
  const rows: [string, number, string?][] = [
    ["Subtotal", Number(order.subtotal)],
    ...(Number(order.discount) > 0
      ? [[order.coupon_code ? `Discount (${order.coupon_code})` : "Discount", -Number(order.discount)] as [string, number]]
      : []),
    ["GST (18%)", Number(order.tax)],
    ["Shipping", Number(order.shipping_fee), Number(order.shipping_fee) === 0 ? "Free" : undefined],
  ];
  return (
    <dl className="space-y-1.5 text-sm">
      {rows.map(([k, v, label]) => (
        <div key={k} className="flex justify-between">
          <dt className="text-zinc-600">{k}</dt>
          <dd className={cn("num", v < 0 ? "text-green-700" : "text-zinc-900")}>{label ?? (v < 0 ? "−" + money(-v) : money(v))}</dd>
        </div>
      ))}
      <div className="flex justify-between border-t border-zinc-200 pt-2 text-base font-semibold">
        <dt>Total</dt>
        <dd className="num">{money(order.total)}</dd>
      </div>
    </dl>
  );
}

export function PaymentAndAddress({ order }: { order: OrderDetail }) {
  return (
    <Card>
      <CardHeader title="Payment & delivery" />
      <div className="space-y-4 px-5 py-4 text-sm">
        {order.payment && (
          <div className="flex items-center justify-between">
            <div>
              <div className="font-medium">{order.payment.method === "COD" ? "Cash on delivery" : order.payment.method}</div>
              {order.payment.txn_ref && <div className="font-mono text-xs text-zinc-500">{order.payment.txn_ref}</div>}
            </div>
            <PaymentBadge status={order.payment.status} />
          </div>
        )}
        {order.address && (
          <address className="not-italic text-zinc-600">
            <div className="font-medium text-zinc-900">{order.customer_name} · {order.address.label}</div>
            {order.address.line1}
            {order.address.line2 && <>, {order.address.line2}</>}
            <br />
            {order.address.city}, {order.address.state} {order.address.postal_code}
          </address>
        )}
      </div>
    </Card>
  );
}

/** Messages produced asynchronously by the queue worker for this order. */
export function OrderNotifications({ order, showRecipient }: { order: OrderDetail; showRecipient?: boolean }) {
  return (
    <Card>
      <CardHeader title="Notifications" subtitle="Sent by the background worker from queued order events" />
      {order.notifications.length === 0 ? (
        <p className="flex items-center gap-2.5 px-5 py-4 text-sm text-zinc-500" role="status">
          <span className="soft-pulse size-2 shrink-0 rounded-full bg-amber-400" aria-hidden />
          Queued - the background worker will send these shortly.
        </p>
      ) : (
        <ul className="divide-y divide-zinc-100">
          {order.notifications.map((n, i) => (
            <li key={i} className="flex items-start gap-3 px-5 py-3 text-sm animate-fade-in">
              <Mail className="mt-0.5 size-4 shrink-0 text-zinc-400" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-zinc-800">{n.subject}</div>
                <div className="text-xs text-zinc-500">
                  {dateTime(n.created_at)}
                  {showRecipient && n.recipient ? ` · to ${n.recipient}` : ""}
                </div>
              </div>
              <Badge tone={n.status === "FAILED" ? "red" : n.status === "QUEUED" ? "amber" : "green"}>{n.status.toLowerCase()}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
