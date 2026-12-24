"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Package } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { RequireAuth } from "@/components/require-auth";
import { ButtonLink, Card, Empty, ErrorBox, PageTitle, Pagination, Spinner, StatusBadge } from "@/components/ui";
import { api, qs, type OrderSummary, type Page } from "@/lib/api";
import { date, money } from "@/lib/format";

function Orders() {
  const [page, setPage] = useState(1);
  const orders = useQuery({
    queryKey: ["orders", page],
    queryFn: () => api<Page<OrderSummary>>(`/orders${qs({ page, page_size: 10 })}`),
  });
  if (orders.isPending) return <Spinner />;
  if (orders.isError) return <ErrorBox error={orders.error} />;
  if (orders.data.items.length === 0)
    return (
      <Card>
        <Empty icon={<Package className="size-12" />} title="No orders yet">
          <div className="mt-2"><ButtonLink href="/">Start shopping</ButtonLink></div>
        </Empty>
      </Card>
    );
  return (
    <>
      <Card>
        <ul className="divide-y divide-zinc-100">
          {orders.data.items.map((o) => (
            <li key={o.order_id}>
              <Link href={`/orders/${o.order_id}`} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 hover:bg-zinc-50">
                <div className="min-w-32">
                  <div className="font-medium">Order #{o.order_id}</div>
                  <div className="text-sm text-zinc-500">{date(o.order_date)}</div>
                </div>
                <StatusBadge status={o.status} />
                <div className="text-sm text-zinc-600">{o.item_count} item{o.item_count === 1 ? "" : "s"} · {o.payment_method === "COD" ? "Cash on delivery" : o.payment_method}</div>
                <div className="ml-auto font-semibold num">{money(o.total)}</div>
                <ChevronRight className="size-4 text-zinc-400" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      <Pagination page={page} pages={Math.ceil(orders.data.total / orders.data.page_size)} onPage={setPage} />
    </>
  );
}

export default function OrdersPage() {
  return (
    <RequireAuth>
      <PageTitle title="My orders" />
      <Orders />
    </RequireAuth>
  );
}
