"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { SearchX, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useDeferredValue, useRef, ViewTransition } from "react";
import { DirectionalPage } from "@/components/motion";
import { ProductArt } from "@/components/product-art";
import { Button, Card, Empty, ErrorBox, Pagination, Select, Skeleton, Stars } from "@/components/ui";
import { api, qs, type Category, type Page, type ProductCard, type ProductDetail } from "@/lib/api";
import { cn, money0 } from "@/lib/format";
import { useAddToCart, useMe } from "@/lib/hooks";
import { flyToCart } from "@/lib/motion";

const SORTS = [
  ["popular", "Most popular"],
  ["rating", "Top rated"],
  ["price_asc", "Price: low to high"],
  ["price_desc", "Price: high to low"],
  ["newest", "Newest"],
  ["relevance", "Best match"],
] as const;

function CategoryButton({ active, onClick, children, child }: { active: boolean; onClick: () => void; children: React.ReactNode; child?: boolean }) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative shrink-0 rounded-lg text-left text-sm transition-colors duration-150 lg:w-full",
        child ? "px-3 py-1.5 lg:pl-7" : "px-3 py-2",
        active ? "font-medium text-brand-700" : child ? "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900" : "text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900",
      )}
    >
      {active && (
        <ViewTransition name="category-pill" share="indicator" default="none">
          <span className="absolute inset-0 rounded-lg bg-brand-50 ring-1 ring-inset ring-brand-100" aria-hidden />
        </ViewTransition>
      )}
      <span className="relative">{children}</span>
    </button>
  );
}

function Catalog() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const q = params.get("q") ?? "";
  const category = params.get("category") ? Number(params.get("category")) : null;
  const sort = params.get("sort") ?? (q ? "relevance" : "popular");
  const page = Number(params.get("page") ?? 1);
  const inStock = params.get("in_stock") === "1";

  const set = (patch: Record<string, string | number | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, String(v));
    }
    if (!("page" in patch)) next.delete("page");
    router.push(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const cats = useQuery({ queryKey: ["categories"], queryFn: () => api<Category[]>("/catalog/categories"), staleTime: 300_000 });
  const products = useQuery({
    queryKey: ["products", q, category, sort, page, inStock],
    queryFn: () => api<Page<ProductCard>>(`/catalog/products${qs({ q, category, sort, page, in_stock: inStock, page_size: 12 })}`),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  // Rendering results through a deferred value makes each new result set a
  // transition, so the grid reflows with item identity instead of popping.
  const items = useDeferredValue(products.data?.items);

  const roots = cats.data?.filter((c) => c.parent_id === null) ?? [];
  const active = cats.data?.find((c) => c.category_id === category);

  return (
    <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <h2 className="mb-3 px-3 text-xs font-medium text-zinc-500">Categories</h2>
        <nav className="flex gap-1 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible" aria-label="Categories">
          <CategoryButton active={!category} onClick={() => set({ category: null })}>All products</CategoryButton>
          {roots.map((root) => (
            <div key={root.category_id} className="contents lg:block">
              <CategoryButton active={category === root.category_id} onClick={() => set({ category: root.category_id })}>{root.name}</CategoryButton>
              {cats.data
                ?.filter((c) => c.parent_id === root.category_id)
                .map((child) => (
                  <CategoryButton key={child.category_id} child active={category === child.category_id} onClick={() => set({ category: child.category_id })}>
                    {child.name} <span className="text-zinc-400 num">{child.product_count}</span>
                  </CategoryButton>
                ))}
            </div>
          ))}
        </nav>
      </aside>

      <section>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {q ? <>Results for “{q}”</> : active ? active.name : "All products"}
            </h1>
            <p className="mt-1 min-h-5 text-sm text-zinc-500">
              {products.data ? `${products.data.total} product${products.data.total === 1 ? "" : "s"}` : ""}
              {active?.description ? ` · ${active.description}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 whitespace-nowrap text-sm text-zinc-700">
              <input type="checkbox" checked={inStock} onChange={(e) => set({ in_stock: e.target.checked ? "1" : null })} className="size-4 cursor-pointer rounded accent-brand-500" />
              In stock
            </label>
            <Select value={sort} onChange={(e) => set({ sort: e.target.value })} className="w-48" aria-label="Sort by">
              {SORTS.filter(([k]) => k !== "relevance" || q).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </Select>
          </div>
        </div>

        {products.isError ? (
          <ErrorBox error={products.error} />
        ) : !items ? (
          <CatalogSkeleton />
        ) : items.length === 0 ? (
          <Card>
            <Empty icon={<SearchX className="size-10" />} title="No products match">
              Try a different word or clear the filters.
              <div className="mt-4"><Button variant="secondary" onClick={() => router.push("/")}>Clear filters</Button></div>
            </Empty>
          </Card>
        ) : (
          <>
            <ul
              className={cn(
                "grid grid-cols-1 gap-5 transition-opacity duration-200 sm:grid-cols-2 xl:grid-cols-3",
                products.isPlaceholderData && "opacity-60",
              )}
              aria-busy={products.isFetching}
            >
              {items.map((p) => (
                <ViewTransition key={p.product_id} update="item" enter="item-enter" exit="item-exit" default="none">
                  <li>
                    <ProductTile p={p} />
                  </li>
                </ViewTransition>
              ))}
            </ul>
            <Pagination page={page} pages={products.data?.pages ?? 1} onPage={(p) => set({ page: p })} />
          </>
        )}
      </section>
    </div>
  );
}

function CatalogSkeleton() {
  return (
    <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Loading products">
      {Array.from({ length: 6 }, (_, i) => (
        <li key={i} className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
          <Skeleton className="aspect-[4/3] rounded-none" />
          <div className="space-y-3 p-4">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/3" />
            <div className="flex items-end justify-between pt-3">
              <Skeleton className="h-6 w-20" />
              <Skeleton className="h-8 w-16" />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function ProductTile({ p }: { p: ProductCard }) {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const add = useAddToCart();
  const router = useRouter();
  const art = useRef<HTMLDivElement>(null);
  const low = p.stock_qty > 0 && p.stock_qty <= p.reorder_level;
  const href = `/product/${p.product_id}`;
  // Warm the product page while the pointer is on its way, so the art morph
  // lands on real content instead of a loading state.
  const prefetch = () =>
    qc.prefetchQuery({ queryKey: ["product", p.product_id], queryFn: () => api<ProductDetail>(`/catalog/products/${p.product_id}`), staleTime: 60_000 });

  function onAdd() {
    if (!me?.authenticated) return router.push(`/login?next=${href}`);
    flyToCart(art.current);
    add.mutate({ product_id: p.product_id, name: p.name });
  }

  return (
    <article
      onPointerEnter={prefetch}
      onFocus={prefetch}
      className="group/card relative flex h-full flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs transition-[border-color,box-shadow] duration-300 ease-out hover:border-zinc-300 hover:shadow-[var(--shadow-lift)]"
    >
      <Link href={href} transitionTypes={["nav-forward"]} className="block" tabIndex={-1} aria-hidden>
        <ProductArt ref={art} category={p.category} seed={p.product_id} morphId={p.product_id} className="aspect-[4/3]" />
      </Link>
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <h3 className="font-medium leading-snug">
          <Link href={href} transitionTypes={["nav-forward"]} className="text-zinc-900 transition-colors after:absolute after:inset-0 after:content-[''] group-hover/card:text-brand-700">
            {p.name}
          </Link>
        </h3>
        <div className="flex items-center gap-2 text-xs text-zinc-500">
          <Stars value={p.avg_rating} count={p.n_reviews} />
          <span aria-hidden>·</span>
          <span>{p.category}</span>
        </div>
        <div className="mt-auto flex items-end justify-between pt-3">
          <div>
            <div className="text-lg font-semibold tracking-tight num">{money0(p.unit_price)}</div>
            <div className={cn("text-xs", p.stock_qty === 0 ? "text-red-600" : low ? "text-amber-700" : "text-zinc-500")}>
              {p.stock_qty === 0 ? "Out of stock" : low ? `Only ${p.stock_qty} left` : "In stock"}
            </div>
          </div>
          <Button
            size="sm"
            className="relative z-10"
            disabled={p.stock_qty === 0}
            loading={add.isPending && add.variables?.product_id === p.product_id}
            onClick={onAdd}
            aria-label={`Add ${p.name} to cart`}
          >
            {!(add.isPending && add.variables?.product_id === p.product_id) && <ShoppingCart className="size-4" aria-hidden />} Add
          </Button>
        </div>
      </div>
    </article>
  );
}

export default function CatalogPage() {
  return (
    <DirectionalPage>
      <div>
        <Suspense fallback={<CatalogSkeleton />}>
          <Catalog />
        </Suspense>
      </div>
    </DirectionalPage>
  );
}
