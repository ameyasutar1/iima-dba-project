"use client";

import { useQuery } from "@tanstack/react-query";
import { Badge, Card, ErrorBox, PageTitle, SkeletonTable } from "@/components/ui";
import { api } from "@/lib/api";
import { date, money } from "@/lib/format";

interface CustomerStat {
  customer_id: number;
  customer_name: string;
  email: string;
  member_since: string;
  total_orders: number;
  lifetime_value: number;
  last_order_date: string | null;
  segment: "Platinum" | "Gold" | "Regular" | "New";
}

const TONE = { Platinum: "violet", Gold: "amber", Regular: "brand", New: "zinc" } as const;

export default function CustomersPage() {
  const data = useQuery({ queryKey: ["admin", "customers"], queryFn: () => api<CustomerStat[]>("/admin/customers") });
  if (data.isPending) return <><PageTitle title="Customers" /><SkeletonTable cols={6} /></>;
  if (data.isError) return <ErrorBox error={data.error} />;
  const counts = data.data.reduce<Record<string, number>>((acc, c) => ({ ...acc, [c.segment]: (acc[c.segment] ?? 0) + 1 }), {});
  return (
    <>
      <PageTitle title="Customers" subtitle="v_customer_stats - segment by lifetime value: Platinum ≥ ₹50,000 · Gold ≥ ₹20,000" />
      <div className="mb-4 flex flex-wrap gap-2">
        {(["Platinum", "Gold", "Regular", "New"] as const).map((s) => <Badge key={s} tone={TONE[s]}>{s}: {counts[s] ?? 0}</Badge>)}
      </div>
      <Card className="overflow-x-auto">
        {/* Phones: one card per customer. */}
        <ul className="divide-y divide-zinc-100 sm:hidden">
          {data.data.map((c) => (
            <li key={c.customer_id} className="px-4 py-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium">{c.customer_name}</div>
                  <div className="truncate text-xs text-zinc-500">{c.email}</div>
                </div>
                <Badge tone={TONE[c.segment]}>{c.segment}</Badge>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600">
                <span><span className="font-semibold text-zinc-900 num">{money(c.lifetime_value)}</span> lifetime</span>
                <span className="num">{c.total_orders} order{c.total_orders === 1 ? "" : "s"}</span>
                <span>Last {date(c.last_order_date)}</span>
              </div>
            </li>
          ))}
        </ul>
        <table className="hidden w-full min-w-[720px] text-sm sm:table">
          <thead><tr className="border-b border-zinc-100 text-left text-xs uppercase tracking-wide text-zinc-500">
            <th className="px-5 py-2.5 font-medium">Customer</th><th className="px-3 py-2.5 font-medium">Segment</th><th className="px-3 py-2.5 text-right font-medium">Orders</th>
            <th className="px-3 py-2.5 text-right font-medium">Lifetime value</th><th className="px-3 py-2.5 font-medium">Last order</th><th className="px-5 py-2.5 font-medium">Member since</th>
          </tr></thead>
          <tbody className="divide-y divide-zinc-100">
            {data.data.map((c) => (
              <tr key={c.customer_id}>
                <td className="px-5 py-2.5"><div className="font-medium">{c.customer_name}</div><div className="text-xs text-zinc-500">{c.email}</div></td>
                <td className="px-3 py-2.5"><Badge tone={TONE[c.segment]}>{c.segment}</Badge></td>
                <td className="px-3 py-2.5 text-right num">{c.total_orders}</td>
                <td className="px-3 py-2.5 text-right font-medium num">{money(c.lifetime_value)}</td>
                <td className="px-3 py-2.5 text-zinc-600">{date(c.last_order_date)}</td>
                <td className="px-5 py-2.5 text-zinc-600">{date(c.member_since)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
