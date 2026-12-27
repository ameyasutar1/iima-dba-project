"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, ShoppingCart, Trash2, Truck } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, ViewTransition } from "react";
import { toast } from "sonner";
import { AnimatedMoney, DirectionalPage } from "@/components/motion";
import { ProductArt } from "@/components/product-art";
import { RequireAuth } from "@/components/require-auth";
import { ButtonLink, Card, CardHeader, Empty, ErrorBox, PageTitle, Select, Skeleton } from "@/components/ui";
import { api, errorMessage, type Cart, type Me } from "@/lib/api";
import { money } from "@/lib/format";
import { useCart } from "@/lib/hooks";

const FREE_SHIPPING = 999;

function CartSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_340px]" role="status" aria-label="Loading cart">
      <Card>
        <div className="border-b border-zinc-100 px-5 py-4"><Skeleton className="h-5 w-24" /></div>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex gap-4 border-b border-zinc-100 px-5 py-4 last:border-0">
            <Skeleton className="size-20 shrink-0 rounded-lg" />
            <div className="flex-1 space-y-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-24" /><Skeleton className="mt-4 h-8 w-32" /></div>
            <Skeleton className="h-5 w-16" />
          </div>
        ))}
      </Card>
      <Card className="space-y-3 self-start p-5"><Skeleton className="h-4 w-full" /><Skeleton className="h-3 w-3/4" /><Skeleton className="h-12 w-full" /></Card>
    </div>
  );
}

function CartView() {
  const cart = useCart();
  const qc = useQueryClient();
  const update = useMutation({
    mutationFn: (v: { product_id: number; quantity: number }) =>
      api<Cart>(`/cart/items/${v.product_id}`, { method: "PUT", body: { quantity: v.quantity } }),
    // Removing is instant: the row leaves now and the server confirms after.
    onMutate: async (v) => {
      if (v.quantity !== 0) return;
      await qc.cancelQueries({ queryKey: ["cart"] });
      const prev = qc.getQueryData<Cart>(["cart"]);
      if (prev) {
        const items = prev.items.filter((i) => i.product_id !== v.product_id);
        qc.setQueryData<Cart>(["cart"], {
          ...prev,
          items,
          subtotal: items.reduce((s, i) => s + i.line_total, 0),
          count: items.reduce((s, i) => s + i.quantity, 0),
        });
      }
      return { prev };
    },
    onSuccess: (c) => {
      qc.setQueryData(["cart"], c);
      qc.setQueryData<Me>(["me"], (me) => (me ? { ...me, cart_count: c.count } : me));
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["cart"], ctx.prev);
      toast.error(errorMessage(e));
    },
  });
  // Deferred so each cart change is a transition: rows collapse out, the rest close the gap.
  const c = useDeferredValue(cart.data);

  if (cart.isError) return <ErrorBox error={cart.error} />;
  if (!c) return <CartSkeleton />;
  const freeShipGap = FREE_SHIPPING - c.subtotal;
  const progress = Math.min(1, c.subtotal / FREE_SHIPPING);

  if (c.items.length === 0)
    return (
      <Card>
        <Empty icon={<ShoppingCart className="size-12" />} title="Your cart is empty">
          Your cart is saved to your account, so it follows you across devices.
          <div className="mt-4"><ButtonLink href="/" transitionTypes={["nav-back"]}>Start shopping</ButtonLink></div>
        </Empty>
      </Card>
    );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_340px]">
      <Card>
        <CardHeader title={`${c.count} item${c.count === 1 ? "" : "s"}`} subtitle="Up to 20 of each item per order" />
        {c.issues.length > 0 && (
          <div className="mx-5 mt-4 flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 animate-fade-in" role="alert">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <ul>{c.issues.map((i) => <li key={i}>{i}</li>)}</ul>
          </div>
        )}
        <ul>
          {c.items.map((i) => (
            <ViewTransition key={i.product_id} update="item" exit="item-exit" enter="item-enter" default="none">
              <li className="flex gap-3 border-b border-zinc-100 bg-white px-4 py-4 last:border-0 sm:gap-4 sm:px-5">
                <Link href={`/product/${i.product_id}`} transitionTypes={["nav-forward"]} className="group/card shrink-0" tabIndex={-1} aria-hidden>
                  <ProductArt category={i.category} seed={i.product_id} morphId={i.product_id} className="size-16 rounded-lg sm:size-20" iconClass="size-7 sm:size-8" />
                </Link>
                <div className="flex min-w-0 flex-1 flex-col">
                  <Link href={`/product/${i.product_id}`} transitionTypes={["nav-forward"]} className="line-clamp-2 font-medium leading-snug transition-colors hover:text-brand-700">{i.name}</Link>
                  <span className="text-sm text-zinc-500">{money(i.unit_price)} each</span>
                  <div className="mt-auto flex items-center gap-2 pt-2 sm:gap-3">
                    <Select
                      value={i.quantity}
                      onChange={(e) => update.mutate({ product_id: i.product_id, quantity: Number(e.target.value) })}
                      className="h-9 w-20 sm:h-8"
                      aria-label={`Quantity of ${i.name}`}
                      disabled={update.isPending}
                    >
                      {Array.from({ length: 20 }, (_, n) => n + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                    </Select>
                    <button
                      onClick={() => update.mutate({ product_id: i.product_id, quantity: 0 })}
                      className="pressable inline-flex items-center gap-1 rounded-md p-2 text-sm text-zinc-500 hover:bg-red-50 hover:text-red-700 sm:px-1.5 sm:py-1"
                      aria-label={`Remove ${i.name}`}
                    >
                      <Trash2 className="size-4" aria-hidden /> <span className="hidden sm:inline">Remove</span>
                    </button>
                  </div>
                </div>
                <AnimatedMoney value={i.line_total} className="shrink-0 font-semibold" />
              </li>
            </ViewTransition>
          ))}
        </ul>
      </Card>
      <Card className="self-start p-5 lg:sticky lg:top-24">
        <div className="flex items-baseline justify-between text-sm">
          <span className="text-zinc-600">Subtotal</span>
          <AnimatedMoney value={c.subtotal} className="text-lg font-semibold tracking-tight" />
        </div>
        <p className="mt-1 text-xs text-zinc-500">GST, coupons and shipping are calculated at checkout.</p>
        <div className="mt-4 rounded-lg bg-zinc-50 p-3">
          <div className="flex items-center gap-2 text-xs text-zinc-700">
            <Truck className="size-4 text-brand-600" aria-hidden />
            {freeShipGap > 0 ? <span>Add <span className="font-medium num">{money(freeShipGap)}</span> more for free shipping</span> : <span className="font-medium text-green-700">You&apos;ve unlocked free shipping</span>}
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-200" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label="Progress to free shipping">
            <div
              className="h-full origin-left rounded-full bg-brand-500 transition-transform duration-700 ease-[var(--ease-out-expo)]"
              style={{ transform: `scaleX(${progress})`, backgroundColor: progress >= 1 ? "#16a34a" : undefined }}
            />
          </div>
        </div>
        <ButtonLink href="/checkout" transitionTypes={["nav-forward"]} size="lg" className="group mt-4 w-full">
          Checkout <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />
        </ButtonLink>
      </Card>

      {/* Phones/tablets: subtotal and checkout stay in reach while scrolling the items. */}
      <div className="mobile-bar flex items-center gap-4 lg:hidden">
        <div className="min-w-0">
          <div className="text-xs text-zinc-500">Subtotal · {c.count} item{c.count === 1 ? "" : "s"}</div>
          <AnimatedMoney value={c.subtotal} className="text-lg font-semibold tracking-tight" />
        </div>
        <ButtonLink href="/checkout" transitionTypes={["nav-forward"]} size="lg" className="ml-auto flex-1 sm:max-w-xs">
          Checkout <ArrowRight className="size-4" aria-hidden />
        </ButtonLink>
      </div>
    </div>
  );
}

export default function CartPage() {
  return (
    <DirectionalPage>
      <div>
        <RequireAuth>
          <PageTitle title="Your cart" />
          <CartView />
        </RequireAuth>
      </div>
    </DirectionalPage>
  );
}
