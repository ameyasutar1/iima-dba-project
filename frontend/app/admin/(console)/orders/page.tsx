"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, ViewTransition } from "react";
import { Card, ErrorBox, Input, PageTitle, Pagination, PaymentBadge, SkeletonTable, StatusBadge, statusLabel } from "@/components/ui";
import { api, qs, type OrderStatus, type OrderSummary, type Page } from "@/lib/api";
import { cn, dateTime, money } from "@/lib/format";

const TABS: (OrderStatus | "")[] = ["", "PENDING", "CONFIRMED", "SHIPPED", "DELIVERED", "CANCELLED"];

function Orders() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const status = params.get("status") ?? "";
  const q = params.get("q") ?? "";
  const page = Number(params.get("page") ?? 1);
  const [search, setSearch] = useState(q);
  const set = (patch: Record<string, string | number>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) (v === "" ? next.delete(k) : next.set(k, String(v)));
    if (!("page" in patch)) next.delete("page");
    router.push(`${pathname}?${next}`);
  };

  const data = useQuery({
    queryKey: ["admin", "orders", status, q, page],
    queryFn: () => api<Page<OrderSummary> & { counts: Record<string, number> }>(`/admin/orders${qs({ status, q, page, page_size: 25 })}`),
    placeholderData: keepPreviousData,
  });
  const counts = data.data?.counts ?? {};
  const all = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <>
      <PageTitle title="Orders" subtitle="Move orders through PENDING → CONFIRMED → SHIPPED → DELIVERED" />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {/* Phones: the status tabs swipe sideways instead of wrapping onto three lines. */}
        <div className="no-scrollbar -mx-4 w-[calc(100%+2rem)] overflow-x-auto px-4 sm:mx-0 sm:w-auto sm:max-w-full sm:px-0">
        <div className="flex w-max gap-1 rounded-lg bg-zinc-100 p-1 sm:w-auto sm:flex-wrap" role="tablist">
          {TABS.map((t) => (
            <button key={t || "all"} role="tab" aria-selected={status === t} onClick={() => set({ status: t })} className={cn("relative shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-sm transition-colors duration-150 sm:py-1.5", status === t ? "font-medium text-zinc-900" : "text-zinc-600 hover:text-zinc-900")}>
              {status === t && (
                <ViewTransition name="orders-tab-pill" share="indicator" default="none">
                  <span className="absolute inset-0 rounded-md bg-white shadow-sm" aria-hidden />
                </ViewTransition>
              )}
              <span className="relative">{t ? statusLabel(t) : "All"} <span className="text-zinc-400 num">{t ? counts[t] ?? 0 : all}</span></span>
            </button>
          ))}
        </div>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); set({ q: search.trim() }); }} className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
          <Input type="search" enterKeyHint="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Order #, customer or email" className="pl-9" aria-label="Search orders" />
        </form>
      </div>
      {data.isError ? <ErrorBox error={data.error} /> : data.isPending ? <SkeletonTable cols={6} /> : (
        <>
          <Card className={cn("overflow-x-auto transition-opacity duration-200", data.isPlaceholderData && "opacity-60")}>
            {/* Phones: one tappable card per order. */}
            <ul className="divide-y divide-zinc-100 sm:hidden">
              {data.data.items.map((o) => (
                <li key={o.order_id}>
                  <Link href={`/admin/orders/${o.order_id}`} transitionTypes={["nav-forward"]} className="block px-4 py-3 text-sm transition-colors active:bg-zinc-50">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-medium">#{o.order_id} <span className="font-normal text-zinc-500">· {dateTime(o.order_date)}</span></span>
                      <span className="shrink-0 font-semibold num">{money(o.total)}</span>
                    </div>
                    <div className="mt-0.5 truncate text-zinc-600">{o.customer_name} <span className="text-zinc-400">· {o.city}, {o.state}</span></div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <StatusBadge status={o.status} />
                      <span className="text-xs text-zinc-500">{o.payment_method}</span>
                      <PaymentBadge status={o.payment_status} />
                      <span className="ml-auto text-xs text-zinc-500">{o.item_count} item{o.item_count === 1 ? "" : "s"}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
            <table className="hidden w-full min-w-[760px] text-sm sm:table">
              <thead><tr className="border-b border-zinc-100 text-left text-xs uppercase tracking-wide text-zinc-500">
                <th className="px-5 py-2.5 font-medium">Order</th><th className="px-3 py-2.5 font-medium">Customer</th><th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 font-medium">Payment</th><th className="px-3 py-2.5 text-right font-medium">Items</th><th className="px-5 py-2.5 text-right font-medium">Total</th>
              </tr></thead>
              <tbody className="divide-y divide-zinc-100">
                {data.data.items.map((o) => (
                  <tr key={o.order_id} className="cursor-pointer transition-colors duration-150 hover:bg-zinc-50" onClick={() => router.push(`/admin/orders/${o.order_id}`, { transitionTypes: ["nav-forward"] })}>
                    <td className="px-5 py-2.5"><Link href={`/admin/orders/${o.order_id}`} transitionTypes={["nav-forward"]} className="font-medium transition-colors hover:text-brand-700">#{o.order_id}</Link><div className="text-xs text-zinc-500">{dateTime(o.order_date)}</div></td>
                    <td className="px-3 py-2.5"><div>{o.customer_name}</div><div className="text-xs text-zinc-500">{o.city}, {o.state}</div></td>
                    <td className="px-3 py-2.5"><StatusBadge status={o.status} /></td>
                    <td className="px-3 py-2.5"><div className="flex items-center gap-2"><span className="text-zinc-600">{o.payment_method}</span><PaymentBadge status={o.payment_status} /></div></td>
                    <td className="px-3 py-2.5 text-right num">{o.item_count}</td>
                    <td className="px-5 py-2.5 text-right font-medium num">{money(o.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.data.items.length === 0 && <p className="px-5 py-8 text-center text-sm text-zinc-500">No orders match.</p>}
          </Card>
          <Pagination page={page} pages={Math.ceil(data.data.total / data.data.page_size)} onPage={(p) => set({ page: p })} />
        </>
      )}
    </>
  );
}

export default function AdminOrdersPage() {
  return <Suspense fallback={<SkeletonTable cols={6} />}><Orders /></Suspense>;
}
