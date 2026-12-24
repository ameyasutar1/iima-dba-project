"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgePercent, Banknote, CreditCard, Landmark, Lock, Smartphone, Tag } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { RequireAuth } from "@/components/require-auth";
import { Button, Card, CardHeader, ErrorBox, Input, PageTitle, Spinner } from "@/components/ui";
import { api, errorMessage, type Address, type Cart, type Coupon, type PaymentMethod, type Quote } from "@/lib/api";
import { cn, money } from "@/lib/format";

const METHODS: { id: PaymentMethod; label: string; icon: typeof CreditCard; note: string }[] = [
  { id: "UPI", label: "UPI", icon: Smartphone, note: "Instant - order confirmed right away" },
  { id: "CARD", label: "Card", icon: CreditCard, note: "Credit or debit card" },
  { id: "NETBANKING", label: "Net banking", icon: Landmark, note: "All major banks" },
  { id: "COD", label: "Cash on delivery", icon: Banknote, note: "Order stays pending until confirmed" },
];

function Checkout() {
  const router = useRouter();
  const qc = useQueryClient();
  const ctx = useQuery({
    queryKey: ["checkout"],
    queryFn: () => api<{ cart: Cart; addresses: Address[]; coupons: Coupon[] }>("/checkout"),
  });
  const [addressId, setAddressId] = useState<number | null>(null);
  const [method, setMethod] = useState<PaymentMethod>("UPI");
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState<string | null>(null);
  // One idempotency key per checkout attempt: a double-click or a retried
  // request after a network error can never create two orders.
  const idemKey = useRef<string>(crypto.randomUUID());

  useEffect(() => {
    if (ctx.data && addressId === null) setAddressId(ctx.data.addresses[0]?.address_id ?? null);
  }, [ctx.data, addressId]);

  const quote = useQuery({
    queryKey: ["quote", coupon, ctx.data?.cart.subtotal],
    queryFn: () => api<Quote>("/checkout/quote", { body: { coupon } }),
    enabled: !!ctx.data && ctx.data.cart.items.length > 0,
    retry: false,
  });

  useEffect(() => {
    if (quote.isError && coupon) {
      toast.error(errorMessage(quote.error));
      setCoupon(null);
    }
  }, [quote.isError, quote.error, coupon]);

  const place = useMutation({
    mutationFn: () =>
      api<{ order_id: number }>("/checkout", {
        body: { address_id: addressId, method, coupon },
        headers: { "Idempotency-Key": idemKey.current },
      }),
    onSuccess: (o) => {
      toast.success(`Order #${o.order_id} placed!`);
      qc.invalidateQueries({ queryKey: ["cart"] });
      qc.invalidateQueries({ queryKey: ["me"] });
      qc.invalidateQueries({ queryKey: ["orders"] });
      router.push(`/orders/${o.order_id}?placed=1`);
    },
    onError: (e) => {
      toast.error(errorMessage(e));
      idemKey.current = crypto.randomUUID();      // the attempt failed: the next one is a new attempt
      qc.invalidateQueries({ queryKey: ["checkout"] });
    },
  });

  if (ctx.isPending) return <Spinner />;
  if (ctx.isError) return <ErrorBox error={ctx.error} />;
  const { cart, addresses, coupons } = ctx.data;
  if (cart.items.length === 0)
    return (
      <Card className="p-8 text-center text-sm text-zinc-600">
        Your cart is empty. <Link href="/" className="font-medium text-brand-700 hover:underline">Browse products</Link>
      </Card>
    );
  const q = quote.data;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-6">
        <Card>
          <CardHeader title="1. Delivery address" action={<Link href="/account" className="text-sm font-medium text-brand-700 hover:underline">Manage</Link>} />
          <div className="grid gap-3 p-5 sm:grid-cols-2">
            {addresses.map((a) => (
              <label key={a.address_id} className={cn("cursor-pointer rounded-lg border p-4 text-sm", addressId === a.address_id ? "border-brand-500 ring-2 ring-brand-100" : "border-zinc-200 hover:border-zinc-300")}>
                <input type="radio" name="address" className="sr-only" checked={addressId === a.address_id} onChange={() => setAddressId(a.address_id)} />
                <div className="font-medium">{a.label}{a.is_default && <span className="ml-2 text-xs font-normal text-zinc-500">default</span>}</div>
                <div className="mt-1 text-zinc-600">{a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />{a.city}, {a.state} {a.postal_code}</div>
              </label>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="2. Payment" subtitle="Payment is simulated - no real money moves" />
          <div className="grid gap-3 p-5 sm:grid-cols-2">
            {METHODS.map((m) => (
              <label key={m.id} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-4 text-sm", method === m.id ? "border-brand-500 ring-2 ring-brand-100" : "border-zinc-200 hover:border-zinc-300")}>
                <input type="radio" name="method" className="sr-only" checked={method === m.id} onChange={() => setMethod(m.id)} />
                <m.icon className="mt-0.5 size-5 text-zinc-500" aria-hidden />
                <span><span className="block font-medium">{m.label}</span><span className="text-zinc-500">{m.note}</span></span>
              </label>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="3. Coupon" />
          <div className="space-y-3 p-5">
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setCoupon(couponInput.trim().toUpperCase() || null); }}>
              <Input value={couponInput} onChange={(e) => setCouponInput(e.target.value)} placeholder="Enter coupon code" className="uppercase" aria-label="Coupon code" />
              <Button type="submit" variant="secondary">Apply</Button>
            </form>
            {coupons.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {coupons.map((c) => (
                  <button key={c.code} onClick={() => { setCouponInput(c.code); setCoupon(c.code); }} className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs", coupon === c.code ? "border-brand-500 bg-brand-50 text-brand-800" : "border-dashed border-zinc-300 text-zinc-700 hover:border-zinc-400")}>
                    <Tag className="size-3" aria-hidden />
                    <span className="font-mono font-semibold">{c.code}</span> · {Number(c.discount_pct)}% off{Number(c.min_order_amt) > 0 ? ` over ${money(c.min_order_amt)}` : ""}
                  </button>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      <Card className="self-start lg:sticky lg:top-24">
        <CardHeader title="Order summary" subtitle={`${cart.count} item${cart.count === 1 ? "" : "s"}`} />
        <ul className="max-h-60 divide-y divide-zinc-100 overflow-auto px-5 text-sm">
          {cart.items.map((i) => (
            <li key={i.product_id} className="flex justify-between gap-3 py-2">
              <span className="text-zinc-700">{i.name} <span className="text-zinc-400">× {i.quantity}</span></span>
              <span className="num">{money(i.line_total)}</span>
            </li>
          ))}
        </ul>
        <div className="space-y-1.5 border-t border-zinc-100 p-5 text-sm">
          {quote.isPending ? <Spinner label="Pricing" /> : q && (
            <>
              <Row k="Subtotal" v={money(q.subtotal)} />
              {q.coupon_code && <Row k={<span className="inline-flex items-center gap-1"><BadgePercent className="size-3.5" aria-hidden />{q.coupon_code} ({Number(q.discount_pct)}%)</span>} v={"−" + money(q.discount)} className="text-green-700" />}
              <Row k="GST (18%)" v={money(q.tax)} />
              <Row k="Shipping" v={q.shipping_fee === 0 ? "Free" : money(q.shipping_fee)} />
              <div className="flex justify-between border-t border-zinc-200 pt-2 text-base font-semibold"><span>Total</span><span className="num">{money(q.total)}</span></div>
            </>
          )}
          <Button size="lg" className="mt-4 w-full" disabled={!addressId || !q} loading={place.isPending} onClick={() => place.mutate()}>
            <Lock className="size-4" aria-hidden /> Place order{q ? ` · ${money(q.total)}` : ""}
          </Button>
          <p className="pt-2 text-center text-xs text-zinc-500">Stock is reserved atomically when you place the order.</p>
        </div>
      </Card>
    </div>
  );
}

function Row({ k, v, className }: { k: React.ReactNode; v: string; className?: string }) {
  return <div className={cn("flex justify-between", className)}><span className="text-zinc-600">{k}</span><span className="num">{v}</span></div>;
}

export default function CheckoutPage() {
  return (
    <RequireAuth>
      <PageTitle title="Checkout" />
      <Checkout />
    </RequireAuth>
  );
}
