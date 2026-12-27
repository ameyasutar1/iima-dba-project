"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgePercent, Banknote, Check, CreditCard, Landmark, Lock, Smartphone, Tag } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useRef, useState, ViewTransition } from "react";
import { toast } from "sonner";
import { AnimatedMoney, DirectionalPage } from "@/components/motion";
import { RequireAuth } from "@/components/require-auth";
import { Button, Card, CardHeader, ErrorBox, Input, PageTitle, Skeleton, SkeletonText } from "@/components/ui";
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
    placeholderData: keepPreviousData,       // totals glide to the new figures instead of blanking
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
      router.push(`/orders/${o.order_id}?placed=1`, { transitionTypes: ["nav-forward"] });
    },
    onError: (e) => {
      toast.error(errorMessage(e));
      idemKey.current = crypto.randomUUID();      // the attempt failed: the next one is a new attempt
      qc.invalidateQueries({ queryKey: ["checkout"] });
    },
  });

  if (ctx.isPending) return <CheckoutSkeleton />;
  if (ctx.isError) return <ErrorBox error={ctx.error} />;
  const { cart, addresses, coupons } = ctx.data;
  if (cart.items.length === 0)
    return (
      <Card className="p-8 text-center text-sm text-zinc-600">
        Your cart is empty. <Link href="/" transitionTypes={["nav-back"]} className="font-medium text-brand-700 hover:underline">Browse products</Link>
      </Card>
    );
  const q = quote.data;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-6">
        <Card>
          <CardHeader title="1. Delivery address" action={<Link href="/account" className="text-sm font-medium text-brand-700 hover:underline">Manage</Link>} />
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-5">
            {addresses.map((a) => (
              <Option key={a.address_id} id={String(a.address_id)} name="address-indicator" selected={addressId === a.address_id} onSelect={() => setAddressId(a.address_id)} group="address">
                <div className="font-medium">{a.label}{a.is_default && <span className="ml-2 text-xs font-normal text-zinc-500">default</span>}</div>
                <div className="mt-1 text-zinc-600">{a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />{a.city}, {a.state} {a.postal_code}</div>
              </Option>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="2. Payment" subtitle="Payment is simulated - no real money moves" />
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-5">
            {METHODS.map((m) => (
              <Option key={m.id} id={m.id} name="method-indicator" selected={method === m.id} onSelect={() => setMethod(m.id)} group="method" className="flex items-start gap-3">
                <m.icon className={cn("mt-0.5 size-5 transition-colors duration-200", method === m.id ? "text-brand-600" : "text-zinc-500")} aria-hidden />
                <span><span className="block font-medium">{m.label}</span><span className="text-zinc-500">{m.note}</span></span>
              </Option>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="3. Coupon" />
          <div className="space-y-3 p-4 sm:p-5">
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setCoupon(couponInput.trim().toUpperCase() || null); }}>
              <Input value={couponInput} onChange={(e) => setCouponInput(e.target.value)} placeholder="Enter coupon code" className="uppercase" aria-label="Coupon code" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done" />
              <Button type="submit" variant="secondary">Apply</Button>
            </form>
            {coupons.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {coupons.map((c) => (
                  <button key={c.code} onClick={() => { setCouponInput(c.code); setCoupon(c.code); }} className={cn("pressable inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs sm:py-1", coupon === c.code ? "border-brand-500 bg-brand-50 text-brand-800" : "border-dashed border-zinc-300 text-zinc-700 hover:border-zinc-400 hover:bg-zinc-50")}>
                    {coupon === c.code ? <Check className="size-3 animate-pop-in" aria-hidden /> : <Tag className="size-3" aria-hidden />}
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
              <AnimatedMoney value={i.line_total} />
            </li>
          ))}
        </ul>
        <div className="space-y-1.5 border-t border-zinc-100 p-5 text-sm">
          {quote.isPending ? (
            <div className="space-y-2.5 py-1" role="status" aria-label="Pricing"><SkeletonText lines={4} /></div>
          ) : q && (
            <div className={cn("space-y-1.5 transition-opacity duration-200", quote.isPlaceholderData && "opacity-60")}>
              <Row k="Subtotal" v={q.subtotal} />
              {q.coupon_code && (
                <Row
                  key={q.coupon_code}
                  k={<span className="inline-flex items-center gap-1"><BadgePercent className="size-3.5" aria-hidden />{q.coupon_code} ({Number(q.discount_pct)}%)</span>}
                  v={-q.discount}
                  className="text-green-700 animate-rise-in"
                />
              )}
              <Row k="GST (18%)" v={q.tax} />
              <Row k="Shipping" v={q.shipping_fee} free />
              <div className="flex justify-between border-t border-zinc-200 pt-2 text-base font-semibold"><span>Total</span><AnimatedMoney value={q.total} /></div>
            </div>
          )}
          {/* Phones/tablets use the pinned bar below instead. */}
          <div className="hidden lg:block">
            <Button size="lg" className="mt-4 w-full" disabled={!addressId || !q} loading={place.isPending} onClick={() => place.mutate()}>
              {!place.isPending && <Lock className="size-4" aria-hidden />} Place order{q && <> · <AnimatedMoney value={q.total} /></>}
            </Button>
          </div>
          <p className="pt-2 text-center text-xs text-zinc-500">Stock is reserved atomically when you place the order.</p>
        </div>
      </Card>

      <div className="mobile-bar flex items-center gap-4 lg:hidden">
        <div className="min-w-0">
          <div className="text-xs text-zinc-500">Total incl. GST</div>
          {q ? <AnimatedMoney value={q.total} className="text-lg font-semibold tracking-tight" /> : <Skeleton className="mt-1 h-6 w-24" />}
        </div>
        <Button size="lg" className="ml-auto flex-1 sm:max-w-xs" disabled={!addressId || !q} loading={place.isPending} onClick={() => place.mutate()}>
          {!place.isPending && <Lock className="size-4" aria-hidden />} Place order
        </Button>
      </div>
    </div>
  );
}

function Row({ k, v, className, free }: { k: React.ReactNode; v: number; className?: string; free?: boolean }) {
  return (
    <div className={cn("flex justify-between", className)}>
      <span className="text-zinc-600">{k}</span>
      {free && v === 0 ? <span className="font-medium text-green-700 animate-fade-in">Free</span> : v < 0 ? <span className="num">−<AnimatedMoney value={-v} /></span> : <AnimatedMoney value={v} />}
    </div>
  );
}

/**
 * A radio card. The selected ring is one shared element, so choosing another
 * option slides the ring across instead of fading one out and another in.
 */
function Option({ id, name, group, selected, onSelect, className, children }: {
  id: string;
  name: string;
  group: string;
  selected: boolean;
  onSelect: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label
      data-option={`${group}-${id}`}
      className={cn(
        "relative cursor-pointer rounded-lg border p-4 text-sm transition-[border-color,background-color] duration-200",
        selected ? "border-transparent bg-brand-50/40" : "border-zinc-200 hover:border-zinc-300 hover:bg-zinc-50/60",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-500",
        className,
      )}
    >
      <input type="radio" name={group} className="sr-only" checked={selected} onChange={() => startTransition(onSelect)} />
      {selected && (
        <ViewTransition name={name} share="indicator" default="none">
          <span className="pointer-events-none absolute inset-0 rounded-lg border-2 border-brand-500 shadow-[0_0_0_4px_rgb(37_125_224/0.12)]" aria-hidden />
        </ViewTransition>
      )}
      {children}
    </label>
  );
}

function CheckoutSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_380px]" role="status" aria-label="Loading checkout">
      <div className="space-y-6">
        {[2, 4].map((n, i) => (
          <Card key={i} className="space-y-4 p-5">
            <Skeleton className="h-5 w-40" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{Array.from({ length: n }, (_, j) => <Skeleton key={j} className="h-20" />)}</div>
          </Card>
        ))}
      </div>
      <Card className="space-y-3 self-start p-5"><Skeleton className="h-5 w-32" /><SkeletonText lines={5} /><Skeleton className="h-12 w-full" /></Card>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <DirectionalPage>
      <div>
        <RequireAuth>
          <PageTitle title="Checkout" />
          <Checkout />
        </RequireAuth>
      </div>
    </DirectionalPage>
  );
}
