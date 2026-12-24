"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Minus, Plus, ShieldCheck, ShoppingCart, Truck } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ProductArt } from "@/components/product-art";
import { Button, Card, CardHeader, ErrorBox, Spinner, Stars } from "@/components/ui";
import { api, errorMessage, type ProductDetail, type Review } from "@/lib/api";
import { cn, date, money, money0 } from "@/lib/format";
import { useAddToCart, useMe } from "@/lib/hooks";

export default function ProductPage() {
  const { id } = useParams<{ id: string }>();
  const pid = Number(id);
  const router = useRouter();
  const { data: me } = useMe();
  const add = useAddToCart();
  const [qty, setQty] = useState(1);

  const product = useQuery({ queryKey: ["product", pid], queryFn: () => api<ProductDetail>(`/catalog/products/${pid}`) });
  const reviews = useQuery({ queryKey: ["reviews", pid], queryFn: () => api<Review[]>(`/catalog/products/${pid}/reviews`) });

  if (product.isPending) return <Spinner />;
  if (product.isError) return <ErrorBox error={product.error} />;
  const p = product.data;
  const max = Math.min(20, p.stock_qty);

  return (
    <div className="space-y-10">
      <nav className="flex items-center gap-1 text-sm text-zinc-500" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-zinc-800">Home</Link>
        {p.parent_category && (
          <>
            <ChevronRight className="size-3.5" aria-hidden />
            <Link href={`/?category=${p.parent_category_id}`} className="hover:text-zinc-800">{p.parent_category}</Link>
          </>
        )}
        <ChevronRight className="size-3.5" aria-hidden />
        <Link href={`/?category=${p.category_id}`} className="hover:text-zinc-800">{p.category}</Link>
      </nav>

      <div className="grid gap-10 lg:grid-cols-2">
        <ProductArt category={p.category} seed={p.product_id} className="aspect-square rounded-2xl" iconClass="size-40" />
        <div className="flex flex-col gap-5">
          <div>
            <div className="text-sm text-zinc-500">SKU <span className="font-mono">{p.sku}</span>{p.supplier ? ` · supplied by ${p.supplier}` : ""}</div>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">{p.name}</h1>
            <div className="mt-2"><Stars value={p.avg_rating} count={p.n_reviews} size="md" /></div>
          </div>
          <div className="text-3xl font-semibold num">{money(p.unit_price)}</div>
          {p.description && <p className="leading-relaxed text-zinc-700">{p.description}</p>}

          <div className={cn("text-sm font-medium", p.stock_qty === 0 ? "text-red-600" : p.stock_qty <= p.reorder_level ? "text-amber-700" : "text-green-700")}>
            {p.stock_qty === 0 ? "Out of stock" : p.stock_qty <= p.reorder_level ? `Hurry - only ${p.stock_qty} left` : "In stock, ready to ship"}
          </div>

          {p.stock_qty > 0 && (
            <div className="flex items-center gap-3">
              <div className="flex items-center rounded-lg border border-zinc-300 bg-white">
                <button className="p-2.5 disabled:opacity-40" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="Decrease quantity"><Minus className="size-4" /></button>
                <span className="w-10 text-center num" aria-live="polite">{qty}</span>
                <button className="p-2.5 disabled:opacity-40" onClick={() => setQty((q) => Math.min(max, q + 1))} disabled={qty >= max} aria-label="Increase quantity"><Plus className="size-4" /></button>
              </div>
              <Button
                size="lg"
                className="flex-1"
                loading={add.isPending}
                onClick={() => (me?.authenticated ? add.mutate({ product_id: pid, quantity: qty, name: p.name }) : router.push(`/login?next=/product/${pid}`))}
              >
                <ShoppingCart className="size-5" aria-hidden /> Add to cart
              </Button>
            </div>
          )}

          <ul className="space-y-2 rounded-xl bg-zinc-100/70 p-4 text-sm text-zinc-700">
            <li className="flex gap-2"><Truck className="size-4 shrink-0 text-zinc-500" aria-hidden /> Free shipping on orders of ₹999 or more (₹49 otherwise)</li>
            <li className="flex gap-2"><ShieldCheck className="size-4 shrink-0 text-zinc-500" aria-hidden /> Cancel free of charge any time before your order ships</li>
          </ul>
        </div>
      </div>

      {p.bought_together.length > 0 && (
        <section>
          <h2 className="mb-4 text-lg font-semibold">Frequently bought together</h2>
          <MiniGrid items={p.bought_together.map((b) => ({ ...b, note: `${b.times_together}× in the same order` }))}  />
        </section>
      )}

      <section className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card>
          <CardHeader title={`Reviews (${reviews.data?.length ?? 0})`} subtitle="Only customers who received this product can review it" />
          {reviews.isPending ? (
            <Spinner />
          ) : reviews.data && reviews.data.length > 0 ? (
            <ul className="divide-y divide-zinc-100">
              {reviews.data.map((r) => (
                <li key={r.review_id} className="px-5 py-4">
                  <div className="flex items-center justify-between">
                    <Stars value={r.rating} />
                    <span className="text-xs text-zinc-500">{date(r.created_at)}</span>
                  </div>
                  {r.comment && <p className="mt-2 text-sm text-zinc-700">{r.comment}</p>}
                  <p className="mt-1 text-xs text-zinc-500">{r.reviewer}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-6 text-sm text-zinc-500">No reviews yet.</p>
          )}
        </Card>
        <ReviewForm productId={pid} />
      </section>

      {p.related.length > 0 && (
        <section>
          <h2 className="mb-4 text-lg font-semibold">More in {p.category}</h2>
          <MiniGrid items={p.related.map((r) => ({ ...r, note: "" }))}  />
        </section>
      )}
    </div>
  );
}

function MiniGrid({ items }: { items: { product_id: number; name: string; unit_price: number; category: string; note: string }[] }) {
  return (
    <ul className="grid grid-cols-2 gap-4 md:grid-cols-4">
      {items.map((i) => (
        <li key={i.product_id}>
          <Link href={`/product/${i.product_id}`} className="group block overflow-hidden rounded-xl border border-zinc-200 bg-white hover:shadow-md">
            <ProductArt category={i.category} seed={i.product_id} className="aspect-[4/3]" iconClass="size-10" />
            <div className="p-3">
              <div className="line-clamp-2 text-sm font-medium group-hover:text-brand-700">{i.name}</div>
              <div className="mt-1 text-sm font-semibold num">{money0(i.unit_price)}</div>
              {i.note && <div className="text-xs text-zinc-500">{i.note}</div>}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ReviewForm({ productId }: { productId: number }) {
  const qc = useQueryClient();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const elig = useQuery({
    queryKey: ["review-eligibility", productId],
    queryFn: () => api<{ can_review: boolean; reason: string | null }>(`/catalog/products/${productId}/review-eligibility`),
  });
  const submit = useMutation({
    mutationFn: () => api(`/catalog/products/${productId}/reviews`, { body: { rating, comment: comment || null } }),
    onSuccess: () => {
      toast.success("Thanks for your review!");
      setComment("");
      qc.invalidateQueries({ queryKey: ["reviews", productId] });
      qc.invalidateQueries({ queryKey: ["review-eligibility", productId] });
      qc.invalidateQueries({ queryKey: ["product", productId] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const reason = elig.data?.reason;
  return (
    <Card className="self-start">
      <CardHeader title="Write a review" />
      <div className="px-5 py-4">
        {elig.isPending ? null : elig.data?.can_review ? (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
            <div className="flex gap-1" role="radiogroup" aria-label="Rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={rating === n} onClick={() => setRating(n)} className={cn("rounded-md px-2.5 py-1 text-sm font-medium ring-1 ring-inset", rating >= n ? "bg-amber-50 text-amber-800 ring-amber-300" : "text-zinc-500 ring-zinc-200")}>
                  {n}★
                </button>
              ))}
            </div>
            <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} rows={4} placeholder="What did you think?" className="w-full rounded-lg border border-zinc-300 p-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100" />
            <Button type="submit" loading={submit.isPending} className="w-full">Post review</Button>
          </form>
        ) : (
          <p className="text-sm text-zinc-600">
            {reason === "signed_out" ? <><Link href={`/login?next=/product/${productId}`} className="font-medium text-brand-700 hover:underline">Sign in</Link> to review products you have received.</>
              : reason === "already_reviewed" ? "You have already reviewed this product - thank you!"
              : "You can review this product once an order containing it has been delivered to you."}
          </p>
        )}
      </div>
    </Card>
  );
}
