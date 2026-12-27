"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { toast } from "sonner";
import { DirectionalPage, DrawnCheck } from "@/components/motion";
import { OrderNotifications, OrderTimeline, OrderTotals, PaymentAndAddress } from "@/components/order-parts";
import { RequireAuth } from "@/components/require-auth";
import { Button, Card, CardHeader, ErrorBox, PageTitle, Skeleton, SkeletonText, StatusBadge } from "@/components/ui";
import { api, errorMessage, type OrderDetail } from "@/lib/api";
import { dateTime, money } from "@/lib/format";

function Order() {
  const { id } = useParams<{ id: string }>();
  const placed = useSearchParams().get("placed") === "1";
  const qc = useQueryClient();
  const order = useQuery({
    queryKey: ["order", id],
    queryFn: () => api<OrderDetail>(`/orders/${id}`),
    // Poll briefly while the worker is still sending this order's notifications.
    refetchInterval: (q) => (q.state.data && q.state.data.notifications.length === 0 ? 4000 : false),
  });
  const cancel = useMutation({
    mutationFn: () => api(`/orders/${id}/cancel`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Order cancelled. Items were returned to stock.");
      qc.invalidateQueries({ queryKey: ["order", id] });
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (order.isPending) return <OrderSkeleton />;
  if (order.isError) return <ErrorBox error={order.error} />;
  const o = order.data;
  const cancellable = o.status === "PENDING" || o.status === "CONFIRMED";

  return (
    <>
      {placed && (
        <div className="mb-6 flex items-center gap-4 rounded-xl border border-green-200 bg-gradient-to-br from-green-50 to-emerald-50/60 p-5 text-green-900 animate-rise-in" role="status">
          <DrawnCheck className="size-9 shrink-0 text-green-600" />
          <div>
            <div className="font-semibold">Thank you - order #{o.order_id} is {o.status === "CONFIRMED" ? "confirmed and paid" : "placed"}.</div>
            <div className="text-sm text-green-800">{o.status === "CONFIRMED" ? "A confirmation email is on its way." : "Pay on delivery. A confirmation email is on its way."}</div>
          </div>
        </div>
      )}
      <PageTitle
        title={`Order #${o.order_id}`}
        subtitle={<>Placed {dateTime(o.order_date)} · <StatusBadge status={o.status} /></>}
        action={cancellable && (
          <Button variant="danger" loading={cancel.isPending} onClick={() => confirm("Cancel this order? Items go back to stock and any payment is refunded.") && cancel.mutate()}>
            Cancel order
          </Button>
        )}
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Items" />
            <ul className="divide-y divide-zinc-100">
              {o.items.map((i) => (
                <li key={i.product_id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
                  <div>
                    <Link href={`/product/${i.product_id}`} transitionTypes={["nav-forward"]} className="font-medium transition-colors hover:text-brand-700">{i.name}</Link>
                    <div className="text-zinc-500">{i.quantity} × {money(i.unit_price)}</div>
                  </div>
                  <div className="num">{money(i.line_total)}</div>
                </li>
              ))}
            </ul>
            <div className="border-t border-zinc-100 p-5"><OrderTotals order={o} /></div>
          </Card>
          <OrderNotifications order={o} />
        </div>
        <div className="space-y-6">
          <OrderTimeline order={o} />
          <PaymentAndAddress order={o} />
        </div>
      </div>
    </>
  );
}

function OrderSkeleton() {
  return (
    <div role="status" aria-label="Loading order">
      <div className="mb-6 space-y-2"><Skeleton className="h-8 w-48" /><Skeleton className="h-4 w-64" /></div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px]">
        <Card className="space-y-4 p-5"><Skeleton className="h-5 w-20" /><SkeletonText lines={4} /></Card>
        <Card className="space-y-4 p-5"><Skeleton className="h-5 w-32" /><SkeletonText lines={4} /></Card>
      </div>
    </div>
  );
}

export default function OrderPage() {
  return (
    <DirectionalPage>
      <div>
        <RequireAuth>
          <Suspense fallback={<OrderSkeleton />}><Order /></Suspense>
        </RequireAuth>
      </div>
    </DirectionalPage>
  );
}
