"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { BarList, ChartFrame, ColumnChart } from "@/components/charts";
import { Card, CardHeader, ErrorBox, PageTitle, SkeletonDashboard, StatusBadge, statusLabel } from "@/components/ui";
import { api, type OrderStatus, type OrderSummary } from "@/lib/api";
import { ago, compactMoney, dateTime, money, money0, monthLabel, num } from "@/lib/format";

interface Dashboard {
  kpi: { revenue: number; orders: number; aov: number; customers: number; to_process: number; low_stock: number; revenue_mtd: number };
  monthly: { month: string; orders: number; revenue: number; avg_order_value: number }[];
  by_status: { status: OrderStatus; n: number }[];
  top_products: { product_id: number; sku: string; name: string; category: string; units_sold: number; revenue: number; avg_rating: number | null }[];
  by_category: { category: string; revenue: number }[];
  low_stock: { product_id: number; sku: string; name: string; stock_qty: number; reorder_level: number; supplier: string | null }[];
  recent: OrderSummary[];
  analytics_as_of: string | null;
}

function Kpi({ label, value, sub, href, alert }: { label: string; value: string; sub?: string; href?: string; alert?: boolean }) {
  const body = (
    <Card className="h-full p-4 transition-[box-shadow,border-color] sm:p-5 duration-200 group-hover/tile:border-zinc-300 group-hover/tile:shadow-[var(--shadow-lift)]">
      <div className="flex items-center gap-1.5 text-sm text-zinc-500">
        {alert && <AlertTriangle className="size-3.5 text-amber-600" aria-label="Needs attention" />}
        {label}
      </div>
      <div className="mt-1 text-xl font-semibold tracking-tight num sm:text-2xl">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-zinc-500">{sub}</div>}
    </Card>
  );
  return href ? <Link href={href} transitionTypes={["lateral"]} className="group/tile block">{body}</Link> : body;
}

export default function DashboardPage() {
  const d = useQuery({ queryKey: ["admin", "dashboard"], queryFn: () => api<Dashboard>("/admin/dashboard"), refetchInterval: 30_000 });
  if (d.isPending) return <SkeletonDashboard />;
  if (d.isError) return <ErrorBox error={d.error} />;
  const { kpi, monthly, by_status, top_products, by_category, low_stock, recent } = d.data;

  return (
    <>
      <PageTitle title="Dashboard" subtitle={<>Analytics snapshot refreshed {ago(d.data.analytics_as_of)} (materialized views) · counts are live</>} />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Revenue" value={compactMoney(Number(kpi.revenue))} sub="excl. cancelled" />
        <Kpi label="This month" value={compactMoney(Number(kpi.revenue_mtd))} sub="month to date" />
        <Kpi label="Orders" value={num(kpi.orders)} sub={`AOV ${money0(kpi.aov)}`} />
        <Kpi label="Customers" value={num(kpi.customers)} href="/admin/customers" />
        <Kpi label="To process" value={num(kpi.to_process)} sub="pending + confirmed" href="/admin/orders?status=CONFIRMED" alert={kpi.to_process > 0} />
        <Kpi label="Low stock" value={num(kpi.low_stock)} sub="at/below reorder level" href="/admin/inventory" alert={kpi.low_stock > 0} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr_1fr]">
        <ChartFrame
          title="Revenue by month"
          subtitle="Non-cancelled orders, store time (IST)"
          data={monthly.map((m) => ({ label: monthLabel(m.month), value: Number(m.revenue), hint: `${m.orders} orders · AOV ${money0(m.avg_order_value)}` }))}
          format={money0}
        >
          <ColumnChart
            data={monthly.map((m) => ({ label: monthLabel(m.month), value: Number(m.revenue), hint: `${m.orders} orders · AOV ${money0(m.avg_order_value)}` }))}
            format={money0}
            axisFormat={compactMoney}
          />
        </ChartFrame>
        <ChartFrame title="Revenue by category" subtitle="Ranked, all time" data={by_category.map((c) => ({ label: c.category, value: Number(c.revenue) }))} format={money0}>
          <BarList data={by_category.map((c) => ({ label: c.category, value: Number(c.revenue) }))} format={compactMoney} />
        </ChartFrame>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <ChartFrame title="Orders by status" subtitle="In life-cycle order" data={by_status.map((s) => ({ label: statusLabel(s.status), value: s.n }))} format={(v) => num(v)}>
          <BarList data={by_status.map((s) => ({ label: statusLabel(s.status), value: s.n }))} format={(v) => num(v)} />
        </ChartFrame>
        <Card className="xl:col-span-2">
          <CardHeader title="Top products" subtitle="By revenue" />
          <table className="w-full text-sm">
            <thead><tr className="border-b border-zinc-100 text-left text-xs uppercase tracking-wide text-zinc-500"><th className="px-5 py-2 font-medium">Product</th><th className="hidden px-3 py-2 font-medium sm:table-cell">Category</th><th className="px-3 py-2 text-right font-medium">Units</th><th className="px-5 py-2 text-right font-medium">Revenue</th></tr></thead>
            <tbody className="divide-y divide-zinc-100">
              {top_products.map((p) => (
                <tr key={p.product_id}>
                  <td className="px-5 py-2.5"><div className="font-medium">{p.name}</div><div className="font-mono text-xs text-zinc-500">{p.sku}<span className="font-sans sm:hidden"> · {p.category}</span></div></td>
                  <td className="hidden px-3 py-2.5 text-zinc-600 sm:table-cell">{p.category}</td>
                  <td className="px-3 py-2.5 text-right num">{p.units_sold}</td>
                  <td className="px-5 py-2.5 text-right font-medium num">{money0(p.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader title="Recent orders" action={<Link href="/admin/orders" transitionTypes={["lateral"]} className="text-sm font-medium text-brand-700 hover:underline">All orders</Link>} />
          <ul className="divide-y divide-zinc-100">
            {recent.map((o) => (
              <li key={o.order_id}>
                <Link href={`/admin/orders/${o.order_id}`} transitionTypes={["nav-forward"]} className="flex items-center gap-3 px-5 py-3 text-sm transition-colors duration-150 hover:bg-zinc-50 sm:gap-4 sm:py-2.5">
                  <span className="w-12 shrink-0 font-medium">#{o.order_id}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{o.customer_name} <span className="hidden text-zinc-500 sm:inline">· {o.city}</span></span>
                    <span className="block truncate text-xs text-zinc-500 sm:hidden">{o.city} · {dateTime(o.order_date)}</span>
                  </span>
                  <span className="hidden sm:contents"><StatusBadge status={o.status} /></span>
                  <span className="hidden shrink-0 whitespace-nowrap text-right text-zinc-500 sm:block">{dateTime(o.order_date)}</span>
                  <span className="flex shrink-0 flex-col items-end gap-1 sm:w-24">
                    <span className="font-medium num">{money(o.total)}</span>
                    <span className="sm:hidden"><StatusBadge status={o.status} /></span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Reorder list" subtitle="Active products at or below reorder level" action={<Link href="/admin/inventory" transitionTypes={["lateral"]} className="text-sm font-medium text-brand-700 hover:underline">Inventory</Link>} />
          {low_stock.length === 0 ? <p className="px-5 py-6 text-sm text-zinc-500">All products are above their reorder level.</p> : (
            <ul className="divide-y divide-zinc-100">
              {low_stock.map((p) => (
                <li key={p.product_id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                  <div className="min-w-0"><div className="truncate font-medium">{p.name}</div><div className="text-xs text-zinc-500">{p.supplier ?? "No supplier"}</div></div>
                  <span className="whitespace-nowrap text-right"><span className={p.stock_qty === 0 ? "font-semibold text-red-700" : "font-semibold text-amber-700"}>{p.stock_qty}</span><span className="text-zinc-400"> / {p.reorder_level}</span></span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
