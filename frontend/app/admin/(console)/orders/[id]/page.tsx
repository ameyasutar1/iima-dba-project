"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { OrderNotifications, OrderTimeline, OrderTotals, PaymentAndAddress } from "@/components/order-parts";
import { Button, Card, CardHeader, ErrorBox, Field, Input, PageTitle, SkeletonDashboard, StatusBadge, statusLabel } from "@/components/ui";
import { api, errorMessage, type OrderDetail, type OrderStatus } from "@/lib/api";
import { dateTime, money } from "@/lib/format";

export default function AdminOrderPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [carrier, setCarrier] = useState("BlueDart");
  const [tracking, setTracking] = useState("");
  const order = useQuery({ queryKey: ["admin", "order", id], queryFn: () => api<OrderDetail>(`/admin/orders/${id}`) });
  const move = useMutation({
    mutationFn: (status: OrderStatus) =>
      api(`/admin/orders/${id}/status`, { body: { status, carrier: status === "SHIPPED" ? carrier : null, tracking_no: status === "SHIPPED" ? tracking || null : null } }),
    onSuccess: (_d, status) => {
      toast.success(`Order #${id} moved to ${statusLabel(status)}`);
      qc.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (order.isPending) return <SkeletonDashboard tiles={0} />;
  if (order.isError) return <ErrorBox error={order.error} />;
  const o = order.data;
  const next = o.next_status ?? [];

  return (
    <>
      <Link href="/admin/orders" transitionTypes={["nav-back"]} className="group mb-3 inline-flex items-center gap-1 text-sm text-zinc-500 transition-colors hover:text-zinc-800"><ArrowLeft className="size-4 transition-transform duration-200 group-hover:-translate-x-0.5" aria-hidden /> Orders</Link>
      <PageTitle title={`Order #${o.order_id}`} subtitle={<span className="break-words">{o.customer_name} · {o.email} · placed {dateTime(o.order_date)} · <StatusBadge status={o.status} /></span>} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Update status" subtitle="The database enforces the life-cycle; illegal moves are rejected by trigger trg_orders_bu" />
            <div className="space-y-4 p-5">
              {next.length === 0 ? (
                <p className="text-sm text-zinc-600">This order is {statusLabel(o.status).toLowerCase()} - a terminal state.</p>
              ) : (
                <>
                  {next.includes("SHIPPED") && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field label="Carrier"><Input value={carrier} onChange={(e) => setCarrier(e.target.value)} /></Field>
                      <Field label="Tracking number" hint="Leave blank to generate one"><Input value={tracking} onChange={(e) => setTracking(e.target.value)} /></Field>
                    </div>
                  )}
                  <div className="grid gap-2 sm:flex sm:flex-wrap">
                    {next.map((s) => (
                      <Button key={s} variant={s === "CANCELLED" ? "danger" : "primary"} loading={move.isPending && move.variables === s}
                        onClick={() => (s !== "CANCELLED" || confirm("Cancel this order? Stock is restored and payment refunded.")) && move.mutate(s)}>
                        Mark {statusLabel(s).toLowerCase()}
                      </Button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </Card>
          <Card>
            <CardHeader title="Items" />
            <table className="w-full text-sm">
              <tbody className="divide-y divide-zinc-100">
                {o.items.map((i) => (
                  <tr key={i.product_id}>
                    <td className="px-5 py-2.5"><div className="font-medium">{i.name}</div><div className="font-mono text-xs text-zinc-500">{i.sku}<span className="font-sans sm:hidden"> · {i.quantity} × {money(i.unit_price)}</span></div></td>
                    <td className="hidden px-3 py-2.5 text-right text-zinc-600 num sm:table-cell">{i.quantity} × {money(i.unit_price)}</td>
                    <td className="px-5 py-2.5 text-right font-medium num">{money(i.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="border-t border-zinc-100 p-5"><OrderTotals order={o} /></div>
          </Card>
          <OrderNotifications order={o} showRecipient />
        </div>
        <div className="space-y-6">
          <OrderTimeline order={o} />
          <PaymentAndAddress order={o} />
        </div>
      </div>
    </>
  );
}
