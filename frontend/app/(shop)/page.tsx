"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { SearchX, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ProductArt } from "@/components/product-art";
import { Button, Card, Empty, ErrorBox, Pagination, Select, Spinner, Stars } from "@/components/ui";
import { api, qs, type Category, type Page, type ProductCard } from "@/lib/api";
import { cn, money0 } from "@/lib/format";
import { useAddToCart, useMe } from "@/lib/hooks";

const SORTS = [
  ["popular", "Most popular"],
  ["rating", "Top rated"],
  ["price_asc", "Price: low to high"],
  ["price_desc", "Price: high to low"],
  ["newest", "Newest"],
  ["relevance", "Best match"],
] as const;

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

  const roots = cats.data?.filter((c) => c.parent_id === null) ?? [];
  const active = cats.data?.find((c) => c.category_id === category);

  return (
    <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-500">Categories</h2>
        <nav className="flex gap-1 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible">
          <button
            onClick={() => set({ category: null })}
            className={cn("shrink-0 rounded-lg px-3 py-2 text-left text-sm", !category ? "bg-brand-50 font-medium text-brand-700" : "text-zinc-700 hover:bg-zinc-100")}
          >
            All products
          </button>
          {roots.map((root) => (
            <div key={root.category_id} className="contents lg:block">
              <button
                onClick={() => set({ category: root.category_id })}
                className={cn("shrink-0 rounded-lg px-3 py-2 text-left text-sm lg:w-full", category === root.category_id ? "bg-brand-50 font-medium text-brand-700" : "text-zinc-700 hover:bg-zinc-100")}
              >
                {root.name}
              </button>
              {cats.data
                ?.filter((c) => c.parent_id === root.category_id)
                .map((child) => (
                  <button
                    key={child.category_id}
                    onClick={() => set({ category: child.category_id })}
                    className={cn("shrink-0 rounded-lg px-3 py-1.5 text-left text-sm lg:w-full lg:pl-7", category === child.category_id ? "bg-brand-50 font-medium text-brand-700" : "text-zinc-600 hover:bg-zinc-100")}
                  >
                    {child.name} <span className="text-zinc-400 num">{child.product_count}</span>
                  </button>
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
            <p className="mt-1 text-sm text-zinc-500">
              {products.data ? `${products.data.total} product${products.data.total === 1 ? "" : "s"}` : " "}
              {active?.description ? ` · ${active.description}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 whitespace-nowrap text-sm text-zinc-700">
              <input type="checkbox" checked={inStock} onChange={(e) => set({ in_stock: e.target.checked ? "1" : null })} className="size-4 rounded accent-brand-500" />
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
        ) : products.isPending ? (
          <Spinner label="Loading products" />
        ) : products.data.items.length === 0 ? (
          <Card>
            <Empty icon={<SearchX className="size-10" />} title="No products match">
              Try a different word or clear the filters.
              <div className="mt-4"><Button variant="secondary" onClick={() => router.push("/")}>Clear filters</Button></div>
            </Empty>
          </Card>
        ) : (
          <>
            <ul className={cn("grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3", products.isPlaceholderData && "opacity-60")}>
              {products.data.items.map((p) => (
                <li key={p.product_id}>
                  <ProductTile p={p} />
                </li>
              ))}
            </ul>
            <Pagination page={page} pages={products.data.pages ?? 1} onPage={(p) => set({ page: p })} />
          </>
        )}
      </section>
    </div>
  );
}

function ProductTile({ p }: { p: ProductCard }) {
  const { data: me } = useMe();
  const add = useAddToCart();
  const router = useRouter();
  const low = p.stock_qty > 0 && p.stock_qty <= p.reorder_level;
  return (
    <Card className="group flex h-full flex-col overflow-hidden transition-shadow hover:shadow-md">
      <Link href={`/product/${p.product_id}`} className="block">
        <ProductArt category={p.category} seed={p.product_id} className="aspect-[4/3]" />
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="text-xs font-medium uppercase tracking-wide text-zinc-500">{p.category}</div>
        <Link href={`/product/${p.product_id}`} className="font-medium leading-snug text-zinc-900 group-hover:text-brand-700">
          {p.name}
        </Link>
        <Stars value={p.avg_rating} count={p.n_reviews} />
        <div className="mt-auto flex items-end justify-between pt-2">
          <div>
            <div className="text-lg font-semibold num">{money0(p.unit_price)}</div>
            <div className={cn("text-xs", p.stock_qty === 0 ? "text-red-600" : low ? "text-amber-700" : "text-zinc-500")}>
              {p.stock_qty === 0 ? "Out of stock" : low ? `Only ${p.stock_qty} left` : "In stock"}
            </div>
          </div>
          <Button
            size="sm"
            disabled={p.stock_qty === 0}
            loading={add.isPending && add.variables?.product_id === p.product_id}
            onClick={() => (me?.authenticated ? add.mutate({ product_id: p.product_id, name: p.name }) : router.push(`/login?next=/product/${p.product_id}`))}
            aria-label={`Add ${p.name} to cart`}
          >
            <ShoppingCart className="size-4" aria-hidden /> Add
          </Button>
        </div>
      </div>
    </Card>
  );
}

export default function CatalogPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <Catalog />
    </Suspense>
  );
}
