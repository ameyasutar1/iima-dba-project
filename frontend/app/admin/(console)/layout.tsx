"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Boxes,
  LayoutDashboard,
  LogOut,
  Package,
  ShoppingBag,
  Tags,
  Users,
  Warehouse,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { Spinner } from "@/components/ui";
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

  useEffect(() => {
    if (me.isError) router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
  }, [me.isError, router, pathname]);

  if (me.isPending || me.isError) return <Spinner />;

  async function logout() {
    await api("/admin/auth/logout", { method: "POST" });
    qc.removeQueries({ queryKey: ["admin-me"] });
    router.push("/admin/login");
  }

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[232px_1fr]">
      <aside className="flex flex-col bg-zinc-900 text-zinc-300 lg:sticky lg:top-0 lg:h-screen">
        <Link href="/admin" className="flex items-center gap-2 px-5 py-5 font-semibold text-white">
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand-500"><ShoppingBag className="size-4" aria-hidden /></span>
          Back office
        </Link>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:overflow-visible">
          {NAV.map((n) => {
            const active = n.href === "/admin" ? pathname === "/admin" : pathname.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} className={cn("flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm", active ? "bg-white/10 font-medium text-white" : "hover:bg-white/5 hover:text-white")}>
                <n.icon className="size-4" aria-hidden /> {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="hidden border-t border-white/10 p-4 text-sm lg:block">
          <div className="font-medium text-white">{me.data.full_name}</div>
          <div className="text-xs uppercase tracking-wide text-zinc-400">{me.data.role}</div>
          <div className="mt-3 flex gap-3 text-xs">
            <Link href="/" className="hover:text-white">View store</Link>
            <button onClick={logout} className="inline-flex items-center gap-1 hover:text-white"><LogOut className="size-3" aria-hidden />Sign out</button>
          </div>
        </div>
      </aside>
      <main className="min-w-0 px-4 py-8 sm:px-8">{children}</main>
    </div>
  );
}
