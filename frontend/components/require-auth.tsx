"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useMe } from "@/lib/hooks";

/** Client-side guard for customer pages (the API enforces access regardless). */
export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { data: me, isPending } = useMe();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (!isPending && !me?.authenticated) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [isPending, me, router, pathname]);
  // Session is almost always cached already; a blank, reserved area avoids a spinner flash.
  if (isPending || !me?.authenticated) return <div className="min-h-[50vh]" aria-busy="true" />;
  return <>{children}</>;
}

/** Only allow local redirect targets (prevents open redirects). */
export function safeNext(next: string | null, fallback = "/"): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : fallback;
}
