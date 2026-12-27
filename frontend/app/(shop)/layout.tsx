import Link from "next/link";
import { SiteHeader } from "@/components/site-header";

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-7xl flex-1 px-[max(1rem,env(safe-area-inset-left))] py-5 sm:px-6 sm:py-8">{children}</main>
      <footer className="border-t border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-6 text-sm text-zinc-500 sm:px-6">
          <span>© 2026 ShopSphere · Prices include 18% GST at checkout · Free shipping over ₹999</span>
          <Link href="/admin" className="py-1 hover:text-zinc-800">Back office</Link>
        </div>
      </footer>
    </div>
  );
}
