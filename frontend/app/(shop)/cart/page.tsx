"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ShoppingCart, Trash2 } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { ProductArt } from "@/components/product-art";
import { RequireAuth } from "@/components/require-auth";
import { ButtonLink, Card, CardHeader, Empty, ErrorBox, PageTitle, Select, Spinner } from "@/components/ui";
import { api, errorMessage, type Cart, type Me } from "@/lib/api";
import { money } from "@/lib/format";
import { useCart } from "@/lib/hooks";

function CartView() {
  const cart = useCart();
  const qc = useQueryClient();
  const update = useMutation({
    mutationFn: (v: { product_id: number; quantity: number }) =>
      api<Cart>(`/cart/items/${v.product_id}`, { method: "PUT", body: { quantity: v.quantity } }),
    onSuccess: (c) => {
      qc.setQueryData(["cart"], c);
      qc.setQueryData<Me>(["me"], (me) => (me ? { ...me, cart_count: c.count } : me));
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (cart.isPending) return <Spinner />;
  if (cart.isError) return <ErrorBox error={cart.error} />;
  const c = cart.data;
  const freeShipGap = 999 - c.subtotal;

  if (c.items.length === 0)
    return (
      <Card>
        <Empty icon={<ShoppingCart className="size-12" />} title="Your cart is empty">
          Your cart is saved to your account, so it follows you across devices.
          <div className="mt-4"><ButtonLink href="/">Start shopping</ButtonLink></div>
        </Empty>
      </Card>
    );

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <Card>
        <CardHeader title={`${c.count} item${c.count === 1 ? "" : "s"}`} subtitle="Up to 20 of each item per order" />
        {c.issues.length > 0 && (
          <div className="mx-5 mt-4 flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="alert">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <ul>{c.issues.map((i) => <li key={i}>{i}</li>)}</ul>
          </div>
        )}
        <ul className="divide-y divide-zinc-100">
          {c.items.map((i) => (
            <li key={i.product_id} className="flex gap-4 px-5 py-4">
              <ProductArt category={i.category} seed={i.product_id} className="size-20 shrink-0 rounded-lg" iconClass="size-8" />
              <div className="flex min-w-0 flex-1 flex-col">
                <Link href={`/product/${i.product_id}`} className="font-medium hover:text-brand-700">{i.name}</Link>
                <span className="text-sm text-zinc-500">{money(i.unit_price)} each</span>
                <div className="mt-auto flex items-center gap-3 pt-2">
                  <Select
                    value={i.quantity}
                    onChange={(e) => update.mutate({ product_id: i.product_id, quantity: Number(e.target.value) })}
                    className="h-8 w-20"
                    aria-label={`Quantity of ${i.name}`}
                    disabled={update.isPending}
                  >
                    {Array.from({ length: 20 }, (_, n) => n + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                  </Select>
                  <button onClick={() => update.mutate({ product_id: i.product_id, quantity: 0 })} className="inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-red-700">
                    <Trash2 className="size-4" aria-hidden /> Remove
                  </button>
                </div>
              </div>
              <div className="font-semibold num">{money(i.line_total)}</div>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="self-start p-5 lg:sticky lg:top-24">
        <div className="flex justify-between text-sm"><span className="text-zinc-600">Subtotal</span><span className="font-semibold num">{money(c.subtotal)}</span></div>
        <p className="mt-2 text-xs text-zinc-500">GST, coupons and shipping are calculated at checkout.</p>
        {freeShipGap > 0 && (
          <p className="mt-3 rounded-lg bg-brand-50 p-2.5 text-xs text-brand-800">Add {money(freeShipGap)} more for free shipping.</p>
        )}
        <ButtonLink href="/checkout" size="lg" className="mt-4 w-full">Checkout</ButtonLink>
      </Card>
    </div>
  );
}

export default function CartPage() {
  return (
    <RequireAuth>
      <PageTitle title="Your cart" />
      <CartView />
    </RequireAuth>
  );
}
