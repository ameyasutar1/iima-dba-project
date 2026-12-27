"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CornerDownLeft, LogOut, Package, Search, ShoppingBag, ShoppingCart, User } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useId, useRef, useState } from "react";
import { RollingCount } from "@/components/motion";
import { api, qs } from "@/lib/api";
import { cn } from "@/lib/format";
import { useMe } from "@/lib/hooks";
import { CART_LANDED } from "@/lib/motion";

function SearchBox() {
  const router = useRouter();
  const params = useSearchParams();
  const listId = useId();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [suggestions, setSuggestions] = useState<{ product_id: number; name: string }[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => setQ(params.get("q") ?? ""), [params]);

  // "/" focuses search from anywhere (unless typing in a field already).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/input|textarea|select/i.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function onChange(v: string) {
    setQ(v);
    setActive(-1);
    clearTimeout(timer.current);
    if (v.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    timer.current = setTimeout(async () => {
      try {
        setSuggestions(await api(`/catalog/suggest${qs({ q: v.trim() })}`));
        setOpen(true);
      } catch {
        setSuggestions([]);
      }
    }, 160);
  }

  function go(productId?: number) {
    setOpen(false);
    input.current?.blur();
    if (productId) router.push(`/product/${productId}`, { transitionTypes: ["nav-forward"] });
    else router.push("/" + qs({ q: q.trim() }), { scroll: false });
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!open || suggestions.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (a + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a <= 0 ? suggestions.length - 1 : a - 1));
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const showList = open && suggestions.length > 0;
  return (
    <form
      role="search"
      className="group/search relative w-full sm:max-w-xl"
      onSubmit={(e) => {
        e.preventDefault();
        go(active >= 0 ? suggestions[active]?.product_id : undefined);
      }}
    >
      <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-zinc-400 transition-colors group-focus-within/search:text-brand-500" aria-hidden />
      <input
        ref={input}
        value={q}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        onFocus={() => suggestions.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        placeholder="Search phones, books, shoes..."
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        aria-label="Search products"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        className="h-10 w-full appearance-none rounded-full border border-zinc-200 bg-zinc-100/70 pl-10 pr-4 text-sm sm:pr-12 [&::-webkit-search-cancel-button]:hidden transition-[background-color,border-color,box-shadow] duration-200 placeholder:text-zinc-400 hover:border-zinc-300 focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-100"
      />
      <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md border border-zinc-200 bg-white px-1.5 font-sans text-[11px] text-zinc-400 transition-opacity group-focus-within/search:opacity-0 sm:block">/</kbd>
      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-12 z-40 origin-top animate-pop-in overflow-hidden rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-[var(--shadow-pop)]"
        >
          {suggestions.map((s, i) => (
            <li key={s.product_id} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <Link
                href={`/product/${s.product_id}`}
                transitionTypes={["nav-forward"]}
                onMouseEnter={() => setActive(i)}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm transition-colors duration-100",
                  i === active ? "bg-brand-50 text-brand-800" : "text-zinc-700",
                )}
              >
                <span className="truncate">{s.name}</span>
                <CornerDownLeft className={cn("size-3.5 shrink-0 transition-opacity", i === active ? "opacity-60" : "opacity-0")} aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

/** Header cart: the landing target for flyToCart(); squashes when something arrives. */
function CartButton({ count }: { count: number }) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const el = ref.current;
    const onLand = () => {
      if (!el) return;
      el.classList.remove("cart-receive");
      void el.offsetWidth; // restart the keyframe on rapid adds
      el.classList.add("cart-receive");
    };
    window.addEventListener(CART_LANDED, onLand);
    return () => window.removeEventListener(CART_LANDED, onLand);
  }, []);
  return (
    <Link
      ref={ref}
      href="/cart"
      data-cart-target
      transitionTypes={["nav-forward"]}
      className="relative rounded-lg p-2.5 text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-900"
      aria-label={`Cart, ${count} item${count === 1 ? "" : "s"}`}
    >
      <ShoppingCart className="size-5" aria-hidden />
      {count > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center overflow-hidden rounded-full bg-brand-500 px-1 text-[11px] font-semibold text-white ring-2 ring-white">
          <RollingCount value={count} />
        </span>
      )}
    </Link>
  );
}

export function SiteHeader() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menuRoot = useRef<HTMLDivElement>(null);

  // iOS Safari never focuses a tapped button, so blur alone can't close the menu:
  // close it on any tap outside instead.
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: PointerEvent) => {
      if (!menuRoot.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [menu]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  async function logout() {
    await api("/auth/logout", { method: "POST" });
    qc.clear();
    router.push("/");
  }

  return (
    <header
      style={{ viewTransitionName: "site-header" }}
      className={cn(
        "sticky top-0 z-30 border-b bg-white/85 backdrop-blur-xl backdrop-saturate-150 transition-[border-color,box-shadow] duration-200",
        scrolled ? "border-zinc-200/80 shadow-[0_6px_20px_-12px_rgb(24_24_27/0.18)]" : "border-transparent",
      )}
    >
      {/* Phones: logo + account/cart on one row, full-width search beneath. sm+: one row. */}
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 px-[max(1rem,env(safe-area-inset-left))] py-2 sm:h-16 sm:flex-nowrap sm:gap-4 sm:px-6 sm:py-0">
        <Link href="/" transitionTypes={["nav-back"]} className="group flex shrink-0 items-center gap-2 font-semibold tracking-tight">
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand-500 text-white shadow-[0_2px_6px_-1px_rgb(37_125_224/0.5)] transition-transform duration-300 ease-[var(--ease-out-expo)] group-hover:-rotate-6">
            <ShoppingBag className="size-4" aria-hidden />
          </span>
          <span>ShopSphere</span>
        </Link>
        <div className="order-last flex basis-full justify-center sm:order-none sm:flex-1 sm:basis-auto">
          <Suspense>
            <SearchBox />
          </Suspense>
        </div>
        <nav className="ml-auto flex shrink-0 items-center gap-1 sm:ml-0">
          {me?.authenticated ? (
            <>
              <Link href="/orders" transitionTypes={["nav-forward"]} className="hidden items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-900 md:flex">
                <Package className="size-4" aria-hidden /> Orders
              </Link>
              <div className="relative" ref={menuRoot}>
                <button
                  onClick={() => setMenu((m) => !m)}
                  onBlur={() => setTimeout(() => setMenu(false), 150)}
                  onKeyDown={(e) => e.key === "Escape" && setMenu(false)}
                  aria-label={`Account menu for ${me.first_name}`}
                  className={cn("flex items-center gap-1.5 rounded-lg px-3 py-2.5 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-900", menu && "bg-zinc-100")}
                  aria-expanded={menu}
                  aria-haspopup="menu"
                >
                  <User className="size-4" aria-hidden /> <span className="hidden sm:inline">{me.first_name}</span>
                </button>
                {menu && (
                  <div role="menu" className="absolute right-0 top-11 w-48 origin-top-right animate-pop-in overflow-hidden rounded-2xl border border-zinc-200 bg-white p-1.5 text-sm shadow-[var(--shadow-pop)]">
                    <Link role="menuitem" href="/account" transitionTypes={["nav-forward"]} onClick={() => setMenu(false)} className="block rounded-xl px-3 py-2.5 transition-colors hover:bg-zinc-100 sm:py-2">My account</Link>
                    <Link role="menuitem" href="/orders" transitionTypes={["nav-forward"]} onClick={() => setMenu(false)} className="block rounded-xl px-3 py-2.5 transition-colors hover:bg-zinc-100 sm:py-2">My orders</Link>
                    <div className="my-1 h-px bg-zinc-100" />
                    <button role="menuitem" onClick={() => { setMenu(false); logout(); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-red-700 sm:py-2 transition-colors hover:bg-red-50">
                      <LogOut className="size-4" aria-hidden /> Sign out
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <Link href="/login" transitionTypes={["nav-forward"]} className="rounded-lg px-3 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-900">Sign in</Link>
          )}
          <CartButton count={me?.cart_count ?? 0} />
        </nav>
      </div>
    </header>
  );
}
