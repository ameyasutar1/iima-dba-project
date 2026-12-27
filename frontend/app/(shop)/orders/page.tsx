"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronRight, Package } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { RequireAuth } from "@/components/require-auth";
import { DirectionalPage } from "@/components/motion";
import { ButtonLink, Card, Empty, ErrorBox, PageTitle, Pagination, Skeleton, StatusBadge } from "@/components/ui";
import { api, qs, type OrderSummary, type Page } from "@/lib/api";
import { date, money } from "@/lib/format";

function Orders() {
  const [page, setPage] = useState(1);
  const orders = useQuery({
    queryKey: ["orders", page],
    queryFn: () => api<Page<OrderSummary>>(`/orders${qs({ page, page_size: 10 })}`),
    placeholderData: keepPreviousData,
  });
  if (orders.isPending)
    return (
      <Card>
        <ul className="divide-y divide-zinc-100" role="status" aria-label="Loading orders">
          {Array.from({ length: 5 }, (_, i) => (
            <li key={i} className="flex items-center gap-6 px-5 py-4">
              <div className="space-y-2"><Skeleton className="h-4 w-28" /><Skeleton className="h-3 w-20" /></div>
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="ml-auto h-5 w-16" />
            </li>
          ))}
        </ul>
      </Card>
    );
  if (orders.isError) return <ErrorBox error={orders.error} />;
  if (orders.data.items.length === 0)
    return (
      <Card>
        <Empty icon={<Package className="size-12" />} title="No orders yet">
          <div className="mt-2"><ButtonLink href="/" transitionTypes={["nav-back"]}>Start shopping</ButtonLink></div>
        </Empty>
      </Card>
    );
  return (
    <>
      <Card className={orders.isPlaceholderData ? "opacity-60 transition-opacity" : "transition-opacity"}>
        <ul className="divide-y divide-zinc-100">
          {orders.data.items.map((o) => (
            <li key={o.order_id}>
              <Link href={`/orders/${o.order_id}`} transitionTypes={["nav-forward"]} className="group flex items-center gap-3 px-4 py-4 transition-colors duration-150 hover:bg-zinc-50 sm:gap-6 sm:px-5">
                <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-6">
                  <div className="sm:min-w-32">
                    <div className="font-medium">Order #{o.order_id}</div>
                    <div className="text-sm text-zinc-500">{date(o.order_date)}</div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 sm:mt-0 sm:gap-x-6">
                    <StatusBadge status={o.status} />
                    <div className="text-sm text-zinc-600">{o.item_count} item{o.item_count === 1 ? "" : "s"} · {o.payment_method === "COD" ? "Cash on delivery" : o.payment_method}</div>
                  </div>
                </div>
                <div className="shrink-0 font-semibold num">{money(o.total)}</div>
                <ChevronRight className="size-4 text-zinc-400 transition-transform duration-200 ease-[var(--ease-out-expo)] group-hover:translate-x-0.5 group-hover:text-zinc-600" aria-hidden />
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
    <DirectionalPage>
      <div>
        <RequireAuth>
          <PageTitle title="My orders" />
          <Orders />
        </RequireAuth>
      </div>
    </DirectionalPage>
  );
}
