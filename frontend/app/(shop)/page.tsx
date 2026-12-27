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
        "relative shrink-0 whitespace-nowrap rounded-full border text-left text-sm transition-colors duration-150 lg:w-full lg:whitespace-normal lg:rounded-lg lg:border-0",
        child ? "px-3 py-1.5 lg:pl-7" : "px-3.5 py-1.5 lg:px-3 lg:py-2",
        active ? "border-transparent font-medium text-brand-700" : "border-zinc-200 bg-white lg:bg-transparent",
        !active && (child ? "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900" : "text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900"),
      )}
    >
      {active && (
        <ViewTransition name="category-pill" share="indicator" default="none">
          <span className="absolute inset-0 rounded-full bg-brand-50 ring-1 ring-inset ring-brand-200 lg:rounded-lg lg:ring-brand-100" aria-hidden />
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
    <div className="grid grid-cols-1 gap-5 sm:gap-8 lg:grid-cols-[220px_1fr]">
      <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        <h2 className="mb-3 hidden px-3 text-xs font-medium text-zinc-500 lg:block">Categories</h2>
        {/* Phones/tablets: one swipeable row of chips that runs to the screen edges. */}
        <nav className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0 lg:pb-0" aria-label="Categories">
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

      <section className="min-w-0">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3 sm:mb-5">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
              {q ? <>Results for “{q}”</> : active ? active.name : "All products"}
            </h1>
            <p className="mt-1 min-h-5 text-sm text-zinc-500">
              {products.data ? `${products.data.total} product${products.data.total === 1 ? "" : "s"}` : ""}
              {active?.description ? ` · ${active.description}` : ""}
            </p>
          </div>
          <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-end">
            <label className="flex cursor-pointer items-center gap-2 whitespace-nowrap py-2 text-sm text-zinc-700">
              <input type="checkbox" checked={inStock} onChange={(e) => set({ in_stock: e.target.checked ? "1" : null })} className="size-4 cursor-pointer rounded accent-brand-500" />
              In stock
            </label>
            <Select value={sort} onChange={(e) => set({ sort: e.target.value })} className="w-44 sm:w-48" aria-label="Sort by">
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
                "grid grid-cols-2 gap-3 transition-opacity duration-200 sm:gap-5 xl:grid-cols-3",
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
    <ul className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-3" role="status" aria-label="Loading products">
      {Array.from({ length: 6 }, (_, i) => (
        <li key={i} className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
          <Skeleton className="aspect-[4/3] rounded-none" />
          <div className="space-y-3 p-3 sm:p-4">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/3" />
            <div className="flex flex-col gap-2 pt-3 sm:flex-row sm:items-end sm:justify-between">
              <Skeleton className="h-6 w-20" />
              <Skeleton className="h-10 w-full sm:h-8 sm:w-16" />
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
      <div className="flex flex-1 flex-col gap-1.5 p-3 sm:p-4">
        <h3 className="line-clamp-2 text-sm font-medium leading-snug sm:text-base">
          <Link href={href} transitionTypes={["nav-forward"]} className="text-zinc-900 transition-colors after:absolute after:inset-0 after:content-[''] group-hover/card:text-brand-700">
            {p.name}
          </Link>
        </h3>
        <div className="flex items-center gap-2 text-xs text-zinc-500">
          <Stars value={p.avg_rating} count={p.n_reviews} />
          <span className="hidden sm:inline" aria-hidden>·</span>
          <span className="hidden truncate sm:inline">{p.category}</span>
        </div>
        {/* Phones: price above a full-width button; wider: side by side. */}
        <div className="mt-auto flex flex-col gap-2 pt-2 sm:flex-row sm:items-end sm:justify-between sm:pt-3">
          <div>
            <div className="text-base font-semibold tracking-tight num sm:text-lg">{money0(p.unit_price)}</div>
            <div className={cn("text-xs", p.stock_qty === 0 ? "text-red-600" : low ? "text-amber-700" : "text-zinc-500")}>
              {p.stock_qty === 0 ? "Out of stock" : low ? `Only ${p.stock_qty} left` : "In stock"}
            </div>
          </div>
          <Button
            className="relative z-10 w-full sm:h-8 sm:w-auto sm:px-3"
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
