"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Badge, Button, Card, CardHeader, ErrorBox, Field, Input, PageTitle, SkeletonTable } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { date, money } from "@/lib/format";
import { useAdminMe } from "@/lib/hooks";

interface AdminCoupon {
  code: string;
  description: string | null;
  discount_pct: number;
  min_order_amt: number;
  valid_from: string;
  valid_to: string;
  is_active: boolean;
  is_live: boolean;
  times_used: number;
  total_discount: number;
}

export default function CouponsPage() {
  const qc = useQueryClient();
  const canEdit = useAdminMe().data?.role === "admin";
  const data = useQuery({ queryKey: ["admin", "coupons"], queryFn: () => api<AdminCoupon[]>("/admin/coupons") });
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({ code: "", description: "", discount_pct: 10, min_order_amt: 0, valid_from: today, valid_to: today });
  const create = useMutation({
    mutationFn: () => api("/admin/coupons", { body: { ...f, description: f.description || null } }),
    onSuccess: () => { toast.success(`Coupon ${f.code.toUpperCase()} created`); setF({ ...f, code: "", description: "" }); qc.invalidateQueries({ queryKey: ["admin", "coupons"] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const toggle = useMutation({
    mutationFn: (code: string) => api(`/admin/coupons/${encodeURIComponent(code)}/toggle`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "coupons"] }),
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (data.isPending) return <><PageTitle title="Coupons" /><SkeletonTable rows={5} /></>;
  if (data.isError) return <ErrorBox error={data.error} />;
  return (
    <>
      <PageTitle title="Coupons" subtitle="Discount limits are enforced by CHECK constraints (0% < discount ≤ 90%, end ≥ start)" />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_360px]">
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-sm">
            <thead><tr className="border-b border-zinc-100 text-left text-xs uppercase tracking-wide text-zinc-500">
              <th className="px-5 py-2.5 font-medium">Code</th><th className="px-3 py-2.5 text-right font-medium">Discount</th><th className="px-3 py-2.5 font-medium">Valid</th>
              <th className="px-3 py-2.5 text-right font-medium">Used</th><th className="px-3 py-2.5 text-right font-medium">Given away</th><th className="px-5 py-2.5 font-medium">Status</th>
            </tr></thead>
            <tbody className="divide-y divide-zinc-100">
              {data.data.map((c) => (
                <tr key={c.code}>
                  <td className="px-5 py-2.5"><div className="font-mono font-semibold">{c.code}</div><div className="text-xs text-zinc-500">{c.description}</div></td>
                  <td className="px-3 py-2.5 text-right num">{Number(c.discount_pct)}%{Number(c.min_order_amt) > 0 && <div className="text-xs text-zinc-500">over {money(c.min_order_amt)}</div>}</td>
                  <td className="px-3 py-2.5 text-zinc-600">{date(c.valid_from)} - {date(c.valid_to)}</td>
                  <td className="px-3 py-2.5 text-right num">{c.times_used}</td>
                  <td className="px-3 py-2.5 text-right num">{money(c.total_discount)}</td>
                  <td className="px-5 py-2.5">
                    <div className="flex items-center gap-2">
                      {c.is_live ? <Badge tone="green">Live</Badge> : c.is_active ? <Badge tone="amber">Out of dates</Badge> : <Badge>Disabled</Badge>}
                      {canEdit && <button className="text-xs font-medium text-brand-700 hover:underline" onClick={() => toggle.mutate(c.code)}>{c.is_active ? "Disable" : "Enable"}</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        {canEdit && (
          <Card className="self-start">
            <CardHeader title="New coupon" />
            <form className="space-y-3 p-5" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
              <Field label="Code"><Input required value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} className="font-mono uppercase" /></Field>
              <Field label="Description"><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Discount %"><Input type="number" step="0.01" required value={f.discount_pct} onChange={(e) => setF({ ...f, discount_pct: Number(e.target.value) })} /></Field>
                <Field label="Min order ₹"><Input type="number" min={0} value={f.min_order_amt} onChange={(e) => setF({ ...f, min_order_amt: Number(e.target.value) })} /></Field>
                <Field label="Valid from"><Input type="date" required value={f.valid_from} onChange={(e) => setF({ ...f, valid_from: e.target.value })} /></Field>
                <Field label="Valid to"><Input type="date" required value={f.valid_to} onChange={(e) => setF({ ...f, valid_to: e.target.value })} /></Field>
              </div>
              <Button type="submit" loading={create.isPending} className="w-full">Create coupon</Button>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}
