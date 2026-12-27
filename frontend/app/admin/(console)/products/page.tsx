"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PackagePlus, Pencil, Plus } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge, Button, Card, ErrorBox, Field, Input, PageTitle, Select, Drawer as Sheet, SkeletonTable } from "@/components/ui";
import { ApiError, api, errorMessage } from "@/lib/api";
import { cn, money, num } from "@/lib/format";
import { useAdminMe } from "@/lib/hooks";

interface AdminProduct {
  product_id: number;
  sku: string;
  name: string;
  description: string | null;
  category_id: number;
  supplier_id: number | null;
  unit_price: number;
  stock_qty: number;
  reorder_level: number;
  is_active: boolean;
  category: string;
  supplier: string | null;
  is_low: boolean;
  units_sold: number;
}
interface Data {
  items: AdminProduct[];
  categories: { category_id: number; name: string; parent_id: number | null }[];
  suppliers: { supplier_id: number; name: string }[];
}

export default function ProductsPage() {
  const qc = useQueryClient();
  const me = useAdminMe();
  const canEdit = me.data?.role === "admin";
  const data = useQuery({ queryKey: ["admin", "products"], queryFn: () => api<Data>("/admin/products") });
  const [editing, setEditing] = useState<AdminProduct | "new" | null>(null);
  const [stockFor, setStockFor] = useState<AdminProduct | null>(null);
  const [filter, setFilter] = useState("");

  const rows = useMemo(() => {
    const f = filter.toLowerCase();
    return (data.data?.items ?? []).filter((p) => !f || p.name.toLowerCase().includes(f) || p.sku.toLowerCase().includes(f) || p.category.toLowerCase().includes(f));
  }, [data.data, filter]);

  if (data.isPending) return <><PageTitle title="Products" /><SkeletonTable cols={6} /></>;
  if (data.isError) return <ErrorBox error={data.error} />;

  return (
    <>
      <PageTitle
        title="Products"
        subtitle={`${data.data.items.length} products · price/catalogue edits are audited by trigger`}
        action={canEdit && <Button onClick={() => setEditing("new")}><Plus className="size-4" aria-hidden /> New product</Button>}
      />
      <Input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by name, SKU or category" className="mb-4 sm:max-w-sm" aria-label="Filter products" />
      <Card className="overflow-x-auto">
        {/* Phones and tablets: a card per product with its actions as full-size buttons. */}
        <ul className="divide-y divide-zinc-100 lg:hidden">
          {rows.map((p) => (
            <li key={p.product_id} className={cn("px-4 py-3 text-sm", !p.is_active && "text-zinc-400")}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium">{p.name}</div>
                  <div className="text-xs text-zinc-500"><span className="font-mono">{p.sku}</span> · {p.category}</div>
                </div>
                <div className="shrink-0 text-right font-semibold num">{money(p.unit_price)}</div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600">
                {p.is_active ? (p.is_low ? <Badge tone="amber">Low stock</Badge> : <Badge tone="green">Active</Badge>) : <Badge>Inactive</Badge>}
                <span className="num">Stock <span className={cn("font-semibold", p.is_low && p.is_active ? "text-amber-700" : "text-zinc-900")}>{p.stock_qty}</span> / {p.reorder_level}</span>
                <span className="num">Sold {num(p.units_sold)}</span>
              </div>
              {canEdit && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button variant="secondary" onClick={() => setStockFor(p)} aria-label={`Change stock of ${p.name}`}><PackagePlus className="size-4" aria-hidden /> Stock</Button>
                  <Button variant="secondary" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`}><Pencil className="size-4" aria-hidden /> Edit</Button>
                </div>
              )}
            </li>
          ))}
          {rows.length === 0 && <li className="px-4 py-8 text-center text-zinc-500">No products match.</li>}
        </ul>
        <table className="hidden w-full min-w-[820px] text-sm lg:table">
          <thead><tr className="border-b border-zinc-100 text-left text-xs uppercase tracking-wide text-zinc-500">
            <th className="px-5 py-2.5 font-medium">Product</th><th className="px-3 py-2.5 font-medium">Category</th><th className="px-3 py-2.5 text-right font-medium">Price</th>
            <th className="px-3 py-2.5 text-right font-medium">Stock</th><th className="px-3 py-2.5 text-right font-medium">Sold</th><th className="px-3 py-2.5 font-medium">Status</th><th className="px-5 py-2.5" />
          </tr></thead>
          <tbody className="divide-y divide-zinc-100">
            {rows.map((p) => (
              <tr key={p.product_id} className={cn("transition-colors duration-150 hover:bg-zinc-50/70", !p.is_active && "text-zinc-400")}>
                <td className="px-5 py-2.5"><div className="font-medium">{p.name}</div><div className="font-mono text-xs text-zinc-500">{p.sku}</div></td>
                <td className="px-3 py-2.5">{p.category}</td>
                <td className="px-3 py-2.5 text-right num">{money(p.unit_price)}</td>
                <td className="px-3 py-2.5 text-right num"><span className={cn(p.is_low && p.is_active && "font-semibold text-amber-700")}>{p.stock_qty}</span><span className="text-zinc-400"> / {p.reorder_level}</span></td>
                <td className="px-3 py-2.5 text-right num">{num(p.units_sold)}</td>
                <td className="px-3 py-2.5">{p.is_active ? (p.is_low ? <Badge tone="amber">Low stock</Badge> : <Badge tone="green">Active</Badge>) : <Badge>Inactive</Badge>}</td>
                <td className="px-5 py-2.5 text-right">
                  {canEdit && (
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setStockFor(p)} aria-label={`Change stock of ${p.name}`}><PackagePlus className="size-4" /> Stock</Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`}><Pencil className="size-4" /></Button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {editing && <ProductDrawer product={editing === "new" ? null : editing} data={data.data} onClose={() => setEditing(null)} onSaved={() => qc.invalidateQueries({ queryKey: ["admin"] })} />}
      {stockFor && <StockDialog product={stockFor} onClose={() => setStockFor(null)} onSaved={() => qc.invalidateQueries({ queryKey: ["admin"] })} />}
    </>
  );
}

/** The console's side sheet: the shared animated <dialog> drawer, always open while mounted. */
function Drawer({ title, onClose, children, closeRef }: { title: string; onClose: () => void; children: React.ReactNode; closeRef?: React.RefObject<(() => void) | null> }) {
  return <Sheet title={title} open onClose={onClose} closeRef={closeRef}>{children}</Sheet>;
}

function ProductDrawer({ product, data, onClose, onSaved }: { product: AdminProduct | null; data: Data; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    sku: product?.sku ?? "",
    name: product?.name ?? "",
    description: product?.description ?? "",
    category_id: product?.category_id ?? data.categories[0]?.category_id ?? 0,
    supplier_id: product?.supplier_id ?? null as number | null,
    unit_price: product?.unit_price ?? 0,
    reorder_level: product?.reorder_level ?? 10,
    is_active: product?.is_active ?? true,
    opening_stock: 0,
  });
  const [fields, setFields] = useState<Record<string, string>>({});
  const close = useRef<(() => void) | null>(null);
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, description: f.description || null, unit_price: Number(f.unit_price), reorder_level: Number(f.reorder_level), opening_stock: Number(f.opening_stock) };
      return product ? api(`/admin/products/${product.product_id}`, { method: "PUT", body }) : api("/admin/products", { body });
    },
    onSuccess: () => { toast.success(product ? "Product updated" : "Product created"); onSaved(); close.current?.(); },
    onError: (e) => { toast.error(errorMessage(e)); if (e instanceof ApiError && e.fields) setFields(e.fields); },
  });
  return (
    <Drawer title={product ? `Edit ${product.sku}` : "New product"} onClose={onClose} closeRef={close}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="SKU" error={fields.sku}><Input required value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value.toUpperCase() })} className="font-mono" /></Field>
          <Field label="Price (₹)" error={fields.unit_price}><Input required type="number" inputMode="decimal" min={0} step="0.01" value={f.unit_price} onChange={(e) => setF({ ...f, unit_price: Number(e.target.value) })} /></Field>
        </div>
        <Field label="Name" error={fields.name}><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Description"><textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className="w-full rounded-lg border border-zinc-300 p-3 text-sm transition-[border-color,box-shadow] hover:border-zinc-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100" /></Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Category">
            <Select value={f.category_id} onChange={(e) => setF({ ...f, category_id: Number(e.target.value) })}>
              {data.categories.map((c) => <option key={c.category_id} value={c.category_id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Supplier">
            <Select value={f.supplier_id ?? ""} onChange={(e) => setF({ ...f, supplier_id: e.target.value ? Number(e.target.value) : null })}>
              <option value="">None</option>
              {data.suppliers.map((s) => <option key={s.supplier_id} value={s.supplier_id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label="Reorder level"><Input type="number" min={0} value={f.reorder_level} onChange={(e) => setF({ ...f, reorder_level: Number(e.target.value) })} /></Field>
          {!product && <Field label="Opening stock" hint="Logged as a RESTOCK"><Input type="number" min={0} value={f.opening_stock} onChange={(e) => setF({ ...f, opening_stock: Number(e.target.value) })} /></Field>}
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-brand-500" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Active (visible and purchasable)</label>
        <Button type="submit" loading={save.isPending} className="w-full">{product ? "Save changes" : "Create product"}</Button>
      </form>
    </Drawer>
  );
}

function StockDialog({ product, onClose, onSaved }: { product: AdminProduct; onClose: () => void; onSaved: () => void }) {
  const [mode, setMode] = useState<"restock" | "adjust">("restock");
  const [qty, setQty] = useState(10);
  const [note, setNote] = useState("");
  const close = useRef<(() => void) | null>(null);
  const save = useMutation({
    mutationFn: () => mode === "restock"
      ? api<{ stock_qty: number }>(`/admin/products/${product.product_id}/restock`, { body: { qty } })
      : api<{ stock_qty: number }>(`/admin/products/${product.product_id}/adjust`, { body: { delta: qty, note } }),
    onSuccess: (r) => { toast.success(`Stock is now ${r.stock_qty}`); onSaved(); close.current?.(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Drawer title={`Stock · ${product.name}`} onClose={onClose} closeRef={close}>
      <p className="mb-4 text-sm text-zinc-600">Current stock <b className="num">{product.stock_qty}</b> (reorder at {product.reorder_level}). Every change is written to the inventory ledger.</p>
      <div className="relative mb-4 grid grid-cols-2 rounded-lg bg-zinc-100 p-1" role="tablist">
        <span
          className="absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-md bg-white shadow-sm transition-transform duration-250 ease-[var(--ease-out-expo)]"
          style={{ transform: mode === "adjust" ? "translateX(100%)" : undefined }}
          aria-hidden
        />
        {(["restock", "adjust"] as const).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setQty(m === "restock" ? 10 : -1); }} className={cn("relative rounded-md py-2 text-sm transition-colors duration-200 sm:py-1.5", mode === m ? "font-medium text-zinc-900" : "text-zinc-600 hover:text-zinc-900")}>
            {m === "restock" ? <>Restock<span className="hidden sm:inline"> (delivery)</span></> : <>Adjust<span className="hidden sm:inline"> (damage, stock-take)</span></>}
          </button>
        ))}
      </div>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label={mode === "restock" ? "Units received" : "Change (negative to remove)"}>
          <Input type="number" required value={qty} onChange={(e) => setQty(Number(e.target.value))} min={mode === "restock" ? 1 : undefined} />
        </Field>
        {mode === "adjust" && <Field label="Reason"><Input required minLength={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. 2 units water-damaged" /></Field>}
        <Button type="submit" loading={save.isPending} className="w-full">{mode === "restock" ? "Add stock" : "Record adjustment"}</Button>
      </form>
    </Drawer>
  );
}
