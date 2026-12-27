"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Badge, Card, CardHeader, ErrorBox, PageTitle, SkeletonTable } from "@/components/ui";
import { api } from "@/lib/api";
import { cn, dateTime } from "@/lib/format";

interface Inventory {
  log: { log_id: number; product_id: number; change_qty: number; reason: string; ref_order_id: number | null; note: string | null; actor: string; created_at: string; sku: string; name: string; balance_after: number }[];
  low_stock: { product_id: number; sku: string; name: string; stock_qty: number; reorder_level: number; supplier: string | null; supplier_email: string | null }[];
}

const REASON_TONE = { SALE: "zinc", CANCELLATION: "violet", RESTOCK: "green", ADJUSTMENT: "amber" } as const;

export default function InventoryPage() {
  const inv = useQuery({ queryKey: ["admin", "inventory"], queryFn: () => api<Inventory>("/admin/inventory") });
  if (inv.isPending) return <><PageTitle title="Inventory" /><SkeletonTable /></>;
  if (inv.isError) return <ErrorBox error={inv.error} />;
  return (
    <>
      <PageTitle title="Inventory" subtitle="Stock ledger written by triggers and procedures - products.stock_qty always equals the sum of its ledger rows" />
      <Card className="mb-6 overflow-x-auto">
        <CardHeader title="Reorder list" subtitle="v_low_stock: active products at or below their reorder level" />
        {inv.data.low_stock.length === 0 ? <p className="px-5 py-6 text-sm text-zinc-500">Nothing to reorder.</p> : (
          <table className="w-full min-w-[520px] text-sm">
            <thead><tr className="border-b border-zinc-100 text-left text-xs uppercase tracking-wide text-zinc-500"><th className="px-5 py-2 font-medium">Product</th><th className="px-3 py-2 text-right font-medium">Stock / reorder</th><th className="px-5 py-2 font-medium">Supplier</th></tr></thead>
            <tbody className="divide-y divide-zinc-100">
              {inv.data.low_stock.map((p) => (
                <tr key={p.product_id}>
                  <td className="px-5 py-2.5"><div className="font-medium">{p.name}</div><div className="font-mono text-xs text-zinc-500">{p.sku}</div></td>
                  <td className="px-3 py-2.5 text-right num"><span className={cn("font-semibold", p.stock_qty === 0 ? "text-red-700" : "text-amber-700")}>{p.stock_qty}</span> / {p.reorder_level}</td>
                  <td className="px-5 py-2.5"><div>{p.supplier ?? "-"}</div>{p.supplier_email && <a className="break-all text-xs text-brand-700 hover:underline" href={`mailto:${p.supplier_email}`}>{p.supplier_email}</a>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Card className="overflow-x-auto">
        <CardHeader title="Stock movements" subtitle="Latest 150 · running balance via a window function" />
        <table className="w-full min-w-[760px] text-sm">
          <thead><tr className="border-b border-zinc-100 text-left text-xs uppercase tracking-wide text-zinc-500">
            <th className="px-5 py-2 font-medium">When</th><th className="px-3 py-2 font-medium">Product</th><th className="px-3 py-2 font-medium">Reason</th>
            <th className="px-3 py-2 text-right font-medium">Change</th><th className="px-3 py-2 text-right font-medium">Balance</th><th className="px-5 py-2 font-medium">By / ref</th>
          </tr></thead>
          <tbody className="divide-y divide-zinc-100">
            {inv.data.log.map((l) => (
              <tr key={l.log_id}>
                <td className="whitespace-nowrap px-5 py-2 text-zinc-500">{dateTime(l.created_at)}</td>
                <td className="px-3 py-2"><span className="font-mono text-xs text-zinc-500">{l.sku}</span> {l.name}</td>
                <td className="px-3 py-2"><Badge tone={REASON_TONE[l.reason as keyof typeof REASON_TONE] ?? "zinc"}>{l.reason.toLowerCase()}</Badge></td>
                <td className={cn("px-3 py-2 text-right font-medium num", l.change_qty > 0 ? "text-green-700" : "text-zinc-800")}>{l.change_qty > 0 ? "+" : "−"}{Math.abs(l.change_qty)}</td>
                <td className="px-3 py-2 text-right num">{l.balance_after}</td>
                <td className="px-5 py-2 text-zinc-600">{l.actor}{l.ref_order_id && <> · <Link href={`/admin/orders/${l.ref_order_id}`} transitionTypes={["nav-forward"]} className="text-brand-700 hover:underline">#{l.ref_order_id}</Link></>}{l.note && <> · {l.note}</>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
