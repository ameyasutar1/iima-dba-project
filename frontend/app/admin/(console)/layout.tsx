"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Boxes,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ShoppingBag,
  Tags,
  Users,
  Warehouse,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, ViewTransition } from "react";
import { Drawer, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { cn } from "@/lib/format";
import { useAdminMe } from "@/lib/hooks";

const NAV = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/orders", label: "Orders", icon: Package },
  { href: "/admin/products", label: "Products", icon: Boxes },
  { href: "/admin/inventory", label: "Inventory", icon: Warehouse },
  { href: "/admin/customers", label: "Customers", icon: Users },
  { href: "/admin/coupons", label: "Coupons", icon: Tags },
  { href: "/admin/reports", label: "SQL reports", icon: BarChart3 },
  { href: "/admin/system", label: "System", icon: Activity },
];

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const me = useAdminMe();
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (me.isError) router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
  }, [me.isError, router, pathname]);

  if (me.isPending || me.isError)
    return (
      <div className="min-h-screen lg:grid lg:grid-cols-[232px_1fr]" aria-busy="true">
        <aside className="hidden bg-zinc-900 lg:block" />
        <div className="h-14 bg-zinc-900 lg:hidden" />
        <div className="space-y-4 px-4 py-6 sm:px-8 sm:py-8"><Skeleton className="h-8 w-48" /><Skeleton className="h-4 w-72 max-w-full" /></div>
      </div>
    );

  async function logout() {
    await api("/admin/auth/logout", { method: "POST" });
    qc.removeQueries({ queryKey: ["admin-me"] });
    router.push("/admin/login");
  }

  const isActive = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(href));
  const current = NAV.find((n) => isActive(n.href));

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[232px_1fr]">
      {/* Phones/tablets: a slim bar naming the section, with every section behind the menu button.
          Only one of this bar and the sidebar is ever displayed, so they can share the view-transition name. */}
      <header
        className="sticky top-0 z-30 flex h-14 items-center gap-3 bg-zinc-900 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] text-white lg:hidden"
        style={{ viewTransitionName: "admin-sidebar" }}
      >
        <Link href="/admin" transitionTypes={["lateral"]} className="flex shrink-0 items-center" aria-label="Back office dashboard">
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand-500 shadow-[0_2px_8px_-2px_rgb(37_125_224/0.6)]"><ShoppingBag className="size-4" aria-hidden /></span>
        </Link>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">Back office</div>
          <div className="truncate text-sm font-semibold">{current?.label ?? "Order"}</div>
        </div>
        <button
          onClick={() => setMenuOpen(true)}
          className="pressable flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-zinc-200 hover:bg-white/10"
          aria-label="Open navigation menu"
          aria-expanded={menuOpen}
          aria-haspopup="dialog"
        >
          <Menu className="size-5" aria-hidden />
        </button>
      </header>
      <Drawer title="Back office" open={menuOpen} onClose={() => setMenuOpen(false)} closeRef={closeMenu} className="max-w-xs">
        <nav className="-mx-2 flex flex-col gap-0.5" aria-label="Back office sections">
          {NAV.map((n) => {
            const active = isActive(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                transitionTypes={["lateral"]}
                onClick={() => closeMenu.current?.()}
                aria-current={active ? "page" : undefined}
                className={cn("flex items-center gap-3 rounded-lg px-3 py-3 text-sm transition-colors", active ? "bg-brand-50 font-medium text-brand-800" : "text-zinc-700 hover:bg-zinc-100")}
              >
                <n.icon className={cn("size-5", active ? "text-brand-600" : "text-zinc-400")} aria-hidden />
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-6 border-t border-zinc-100 pt-5 text-sm">
          <div className="font-medium text-zinc-900">{me.data.full_name}</div>
          <div className="text-xs uppercase tracking-wide text-zinc-500">{me.data.role}</div>
          <div className="mt-4 flex flex-col gap-1">
            <Link href="/" className="-mx-2 rounded-lg px-2 py-2.5 text-zinc-700 hover:bg-zinc-100">View store</Link>
            <button onClick={() => { closeMenu.current?.(); logout(); }} className="-mx-2 inline-flex items-center gap-2 rounded-lg px-2 py-2.5 text-left text-red-700 hover:bg-red-50"><LogOut className="size-4" aria-hidden />Sign out</button>
          </div>
        </div>
      </Drawer>

      <aside className="hidden flex-col bg-zinc-900 text-zinc-300 lg:sticky lg:top-0 lg:flex lg:h-screen" style={{ viewTransitionName: "admin-sidebar" }}>
        <Link href="/admin" transitionTypes={["lateral"]} className="group flex items-center gap-2 px-5 py-5 font-semibold text-white">
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand-500 shadow-[0_2px_8px_-2px_rgb(37_125_224/0.6)]"><ShoppingBag className="size-4 transition-transform duration-300 ease-[var(--ease-out-expo)] group-hover:-rotate-6" aria-hidden /></span>
          Back office
        </Link>
        <nav className="flex flex-1 flex-col gap-1 px-3 pb-3">
          {NAV.map((n) => {
            const active = isActive(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                transitionTypes={["lateral"]}
                aria-current={active ? "page" : undefined}
                className={cn("relative flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors duration-150", active ? "font-medium text-white" : "hover:bg-white/5 hover:text-white")}
              >
                {active && (
                  <ViewTransition name="admin-nav-pill" share="indicator" default="none">
                    <span className="absolute inset-0 rounded-lg bg-white/10 ring-1 ring-inset ring-white/10" aria-hidden />
                  </ViewTransition>
                )}
                <n.icon className={cn("relative size-4 transition-colors", active && "text-brand-300")} aria-hidden />
                <span className="relative">{n.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-white/10 p-4 text-sm">
          <div className="font-medium text-white">{me.data.full_name}</div>
          <div className="text-xs uppercase tracking-wide text-zinc-400">{me.data.role}</div>
          <div className="mt-3 flex gap-3 text-xs">
            <Link href="/" className="transition-colors hover:text-white">View store</Link>
            <button onClick={logout} className="inline-flex items-center gap-1 transition-colors hover:text-white"><LogOut className="size-3" aria-hidden />Sign out</button>
          </div>
        </div>
      </aside>
      <main className="min-w-0 px-[max(1rem,env(safe-area-inset-left))] pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-8 sm:py-8">
        {/* Console sections are siblings: switching between them cross-fades; opening a record slides. */}
        <ViewTransition
          update={{ lateral: "lateral", "nav-forward": "nav-forward", "nav-back": "nav-back", default: "none" }}
          default="none"
        >
          <div>{children}</div>
        </ViewTransition>
      </main>
    </div>
  );
}
