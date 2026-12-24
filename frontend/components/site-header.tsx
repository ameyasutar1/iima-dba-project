"use client";

import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Package, Search, ShoppingBag, ShoppingCart, User } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { api, qs } from "@/lib/api";
import { useMe } from "@/lib/hooks";

function SearchBox() {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [suggestions, setSuggestions] = useState<{ product_id: number; name: string }[]>([]);
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => setQ(params.get("q") ?? ""), [params]);

  function onChange(v: string) {
    setQ(v);
    clearTimeout(timer.current);
    if (v.trim().length < 2) return setSuggestions([]);
    timer.current = setTimeout(async () => {
      try {
        setSuggestions(await api(`/catalog/suggest${qs({ q: v.trim() })}`));
        setOpen(true);
      } catch {
        setSuggestions([]);
      }
    }, 180);
  }

  return (
    <form
      role="search"
      className="relative w-full max-w-xl"
      onSubmit={(e) => {
        e.preventDefault();
        setOpen(false);
        router.push("/" + qs({ q: q.trim() }));
      }}
    >
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
      <input
        value={q}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => suggestions.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Search phones, books, shoes..."
        aria-label="Search products"
        className="h-10 w-full rounded-full border border-zinc-300 bg-zinc-50 pl-9 pr-4 text-sm focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100"
      />
      {open && suggestions.length > 0 && (
        <ul className="absolute inset-x-0 top-12 z-40 overflow-hidden rounded-xl border border-zinc-200 bg-white py-1 shadow-lg">
          {suggestions.map((s) => (
            <li key={s.product_id}>
              <Link href={`/product/${s.product_id}`} className="block px-4 py-2 text-sm hover:bg-zinc-50" onClick={() => setOpen(false)}>
                {s.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

export function SiteHeader() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const router = useRouter();
  const [menu, setMenu] = useState(false);

  async function logout() {
    await api("/auth/logout", { method: "POST" });
    qc.clear();
    router.push("/");
  }

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 font-semibold tracking-tight">
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand-500 text-white">
            <ShoppingBag className="size-4" aria-hidden />
          </span>
          <span className="hidden sm:inline">ShopSphere</span>
        </Link>
        <div className="flex flex-1 justify-center">
          <Suspense>
            <SearchBox />
          </Suspense>
        </div>
        <nav className="flex shrink-0 items-center gap-1">
          {me?.authenticated ? (
            <>
              <Link href="/orders" className="hidden items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-100 md:flex">
                <Package className="size-4" aria-hidden /> Orders
              </Link>
              <div className="relative">
                <button
                  onClick={() => setMenu((m) => !m)}
                  onBlur={() => setTimeout(() => setMenu(false), 150)}
                  className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-100"
                  aria-expanded={menu}
                >
                  <User className="size-4" aria-hidden /> <span className="hidden sm:inline">{me.first_name}</span>
                </button>
                {menu && (
                  <div className="absolute right-0 top-11 w-44 overflow-hidden rounded-xl border border-zinc-200 bg-white py-1 text-sm shadow-lg">
                    <Link href="/account" className="block px-4 py-2 hover:bg-zinc-50">My account</Link>
                    <Link href="/orders" className="block px-4 py-2 hover:bg-zinc-50">My orders</Link>
                    <button onClick={logout} className="flex w-full items-center gap-2 px-4 py-2 text-left text-red-700 hover:bg-red-50">
                      <LogOut className="size-4" aria-hidden /> Sign out
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <Link href="/login" className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100">Sign in</Link>
          )}
          <Link href="/cart" className="relative rounded-lg p-2 text-zinc-700 hover:bg-zinc-100" aria-label={`Cart, ${me?.cart_count ?? 0} items`}>
            <ShoppingCart className="size-5" aria-hidden />
            {!!me?.cart_count && (
              <span className="absolute -right-0.5 -top-0.5 flex min-w-5 items-center justify-center rounded-full bg-brand-500 px-1 text-[11px] font-semibold text-white num">
                {me.cart_count}
              </span>
            )}
          </Link>
        </nav>
      </div>
    </header>
  );
}
