"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Minus, Plus, ShieldCheck, ShoppingCart, Star, Truck } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { DirectionalPage, RollingCount } from "@/components/motion";
import { ProductArt } from "@/components/product-art";
import { Button, Card, CardHeader, ErrorBox, Skeleton, SkeletonText, Stars } from "@/components/ui";
import { api, errorMessage, type Page, type ProductCard, type ProductDetail, type Review } from "@/lib/api";
import { cn, date, money, money0 } from "@/lib/format";
import { useAddToCart, useMe } from "@/lib/hooks";
import { flyToCart } from "@/lib/motion";

/** The catalogue card the visitor just clicked, if it is cached: lets the hero art render in the first commit. */
function useCardPreview(pid: number) {
  const qc = useQueryClient();
  const [preview] = useState(() => {
    for (const [, data] of qc.getQueriesData<Page<ProductCard>>({ queryKey: ["products"] })) {
      const hit = data?.items.find((i) => i.product_id === pid);
      if (hit) return hit;
    }
    return undefined;
  });
  return preview;
}

export default function ProductPage() {
  return (
    <DirectionalPage>
      <div>
        <ProductView />
      </div>
    </DirectionalPage>
  );
}

function ProductView() {
  const { id } = useParams<{ id: string }>();
  const pid = Number(id);
  const router = useRouter();
  const { data: me } = useMe();
  const add = useAddToCart();
  const [qty, setQty] = useState(1);
  const art = useRef<HTMLDivElement>(null);
  const preview = useCardPreview(pid);

  const product = useQuery({ queryKey: ["product", pid], queryFn: () => api<ProductDetail>(`/catalog/products/${pid}`), staleTime: 60_000 });
  const reviews = useQuery({ queryKey: ["reviews", pid], queryFn: () => api<Review[]>(`/catalog/products/${pid}/reviews`) });

  if (product.isError) return <ErrorBox error={product.error} />;
  const p = product.data;
  const head = p ?? preview;

  if (!p) {
    return (
      <div className="space-y-6 sm:space-y-10" role="status" aria-label="Loading product">
        <Skeleton className="h-4 w-56" />
        <div className="grid grid-cols-1 gap-6 sm:gap-10 lg:grid-cols-2">
          {head ? (
            <ProductArt category={head.category} seed={head.product_id} morphId={pid} className="aspect-[4/3] rounded-2xl sm:aspect-square" iconClass="size-28 sm:size-40" />
          ) : (
            <Skeleton className="aspect-[4/3] rounded-2xl sm:aspect-square" />
          )}
          <div className="flex flex-col gap-5">
            {head ? (
              <div>
                <div className="text-sm text-zinc-500">SKU <span className="font-mono">{head.sku}</span></div>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{head.name}</h1>
                <div className="mt-2"><Stars value={head.avg_rating} count={head.n_reviews} size="md" /></div>
              </div>
            ) : (
              <div className="space-y-3"><Skeleton className="h-4 w-40" /><Skeleton className="h-9 w-3/4" /><Skeleton className="h-4 w-32" /></div>
            )}
            {head ? <div className="text-2xl font-semibold num sm:text-3xl">{money(head.unit_price)}</div> : <Skeleton className="h-9 w-32" />}
            <SkeletonText lines={3} />
            <Skeleton className="h-12 w-full" />
          </div>
        </div>
      </div>
    );
  }

  const max = Math.min(20, p.stock_qty);
  function onAdd() {
    if (!me?.authenticated) return router.push(`/login?next=/product/${pid}`);
    flyToCart(art.current);
    add.mutate({ product_id: pid, quantity: qty, name: p!.name });
  }

  // A product can appear in both rails; only its first tile may carry the morph name.
  const seen = new Set<number>([pid]);
  const claim = (id: number) => (seen.has(id) ? undefined : (seen.add(id), id));
  const together = p.bought_together.map((b) => ({ ...b, note: `${b.times_together}× in the same order`, morphId: claim(b.product_id) }));
  const related = p.related.map((r) => ({ ...r, note: "", morphId: claim(r.product_id) }));

  return (
    <div className="space-y-8 sm:space-y-12">
      <nav className="flex flex-wrap items-center gap-1 text-sm text-zinc-500" aria-label="Breadcrumb">
        <Link href="/" transitionTypes={["nav-back"]} className="transition-colors hover:text-zinc-800">Home</Link>
        {p.parent_category && (
          <>
            <ChevronRight className="size-3.5" aria-hidden />
            <Link href={`/?category=${p.parent_category_id}`} transitionTypes={["nav-back"]} className="transition-colors hover:text-zinc-800">{p.parent_category}</Link>
          </>
        )}
        <ChevronRight className="size-3.5" aria-hidden />
        <Link href={`/?category=${p.category_id}`} transitionTypes={["nav-back"]} className="transition-colors hover:text-zinc-800">{p.category}</Link>
      </nav>

      <div className="grid grid-cols-1 gap-6 sm:gap-10 lg:grid-cols-2">
        <ProductArt ref={art} category={p.category} seed={p.product_id} morphId={pid} className="aspect-[4/3] rounded-2xl sm:aspect-square" iconClass="size-28 sm:size-40" />
        <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
          <div>
            <div className="text-sm text-zinc-500">SKU <span className="font-mono">{p.sku}</span>{p.supplier ? ` · supplied by ${p.supplier}` : ""}</div>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{p.name}</h1>
            <div className="mt-2"><Stars value={p.avg_rating} count={p.n_reviews} size="md" /></div>
          </div>
          <div className="text-2xl font-semibold num sm:text-3xl">{money(p.unit_price)}</div>
          {p.description && <p className="max-w-prose leading-relaxed text-zinc-700 animate-fade-in">{p.description}</p>}

          <div className={cn("flex items-center gap-2 text-sm font-medium", p.stock_qty === 0 ? "text-red-600" : p.stock_qty <= p.reorder_level ? "text-amber-700" : "text-green-700")}>
            <span className={cn("size-2 rounded-full", p.stock_qty === 0 ? "bg-red-500" : p.stock_qty <= p.reorder_level ? "bg-amber-500" : "bg-green-500")} aria-hidden />
            {p.stock_qty === 0 ? "Out of stock" : p.stock_qty <= p.reorder_level ? `Hurry - only ${p.stock_qty} left` : "In stock, ready to ship"}
          </div>

          {p.stock_qty > 0 && (
            // Below lg this row is pinned to the bottom of the screen so "Add to cart" is always in reach.
            <div className="mobile-bar flex items-center gap-3">
              <div className="flex items-center rounded-lg border border-zinc-300 bg-white shadow-xs">
                <button className="pressable rounded-l-lg p-3 text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 disabled:pointer-events-none disabled:opacity-40" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="Decrease quantity"><Minus className="size-4" /></button>
                <span className="w-10 overflow-hidden text-center font-medium" aria-live="polite" aria-label={`Quantity ${qty}`}><RollingCount value={qty} /></span>
                <button className="pressable rounded-r-lg p-3 text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 disabled:pointer-events-none disabled:opacity-40" onClick={() => setQty((q) => Math.min(max, q + 1))} disabled={qty >= max} aria-label="Increase quantity"><Plus className="size-4" /></button>
              </div>
              <Button size="lg" className="flex-1" loading={add.isPending} onClick={onAdd}>
                {!add.isPending && <ShoppingCart className="size-5" aria-hidden />} Add to cart
              </Button>
            </div>
          )}

          <ul className="space-y-2 rounded-xl bg-zinc-100/70 p-4 text-sm text-zinc-700">
            <li className="flex gap-2"><Truck className="size-4 shrink-0 text-zinc-500" aria-hidden /> Free shipping on orders of ₹999 or more (₹49 otherwise)</li>
            <li className="flex gap-2"><ShieldCheck className="size-4 shrink-0 text-zinc-500" aria-hidden /> Cancel free of charge any time before your order ships</li>
          </ul>
        </div>
      </div>

      {together.length > 0 && (
        <section>
          <h2 className="mb-4 text-lg font-semibold">Frequently bought together</h2>
          <MiniGrid items={together} />
        </section>
      )}

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px]">
        <Card>
          <CardHeader title={`Reviews (${reviews.data?.length ?? 0})`} subtitle="Only customers who received this product can review it" />
          {reviews.isPending ? (
            <div className="space-y-6 px-5 py-5" role="status" aria-label="Loading reviews">
              {[0, 1, 2].map((i) => <SkeletonText key={i} lines={2} />)}
            </div>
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

      {related.length > 0 && (
        <section>
          <h2 className="mb-4 text-lg font-semibold">More in {p.category}</h2>
          <MiniGrid items={related} />
        </section>
      )}
    </div>
  );
}

function MiniGrid({ items }: { items: { product_id: number; name: string; unit_price: number; category: string; note: string; morphId?: number }[] }) {
  return (
    <ul className="grid grid-cols-2 gap-4 md:grid-cols-4">
      {items.map((i) => (
        <li key={i.product_id}>
          <Link
            href={`/product/${i.product_id}`}
            transitionTypes={["nav-forward"]}
            className="group/card block h-full overflow-hidden rounded-xl border border-zinc-200 bg-white transition-[border-color,box-shadow] duration-300 hover:border-zinc-300 hover:shadow-[var(--shadow-lift)]"
          >
            <ProductArt category={i.category} seed={i.product_id} morphId={i.morphId} className="aspect-[4/3]" iconClass="size-10" />
            <div className="p-3">
              <div className="line-clamp-2 text-sm font-medium transition-colors group-hover/card:text-brand-700">{i.name}</div>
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
  const [hover, setHover] = useState(0);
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
        {elig.isPending ? <SkeletonText lines={3} /> : elig.data?.can_review ? (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
            <div className="flex gap-0.5" role="radiogroup" aria-label="Rating" onMouseLeave={() => setHover(0)}>
              {[1, 2, 3, 4, 5].map((n) => {
                const lit = (hover || rating) >= n;
                return (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={rating === n}
                    aria-label={`${n} star${n > 1 ? "s" : ""}`}
                    onClick={() => setRating(n)}
                    onMouseEnter={() => setHover(n)}
                    className="pressable rounded-md p-1 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-500"
                  >
                    <Star
                      className={cn("size-7 transition-[color,fill,transform] duration-200 ease-[var(--ease-out-expo)]", lit ? "scale-100 fill-amber-400 text-amber-400" : "scale-90 fill-transparent text-zinc-300")}
                      style={{ transitionDelay: lit ? `${(n - 1) * 25}ms` : "0ms" }}
                      strokeWidth={1.5}
                    />
                  </button>
                );
              })}
            </div>
            <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} rows={4} placeholder="What did you think?" className="w-full rounded-lg border border-zinc-300 p-3 text-sm transition-[border-color,box-shadow] hover:border-zinc-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100" />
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
